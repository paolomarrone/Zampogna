/*
	Copyright (C) 2021-2026 Orastron Srl

	Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is
	hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

	THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE
	INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE
	FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
	LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
	ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

	Author: Paolo Marrone
*/

'use strict'

const { prune, valueNumbers } = require('./graph')
const { err, operators } = require('./semantics')
const { topological } = require('./scheduler')

// Resolve feedback before inferring rates. Most graphs need only one pass.
function resolveFeedback(graph, phase, keep) {
	for (;;) {
		const { order, pending, source, dependents } = topological(graph, phase)
		if (!pending.size)
			return { graph, order }

		const cycle = findCycle(pending)
		const group = component(pending, dependents, cycle[0])
		const split = specialize(graph, group, source, order)
		if (!split) {
			const where = phase === 'init' ? 'init scheduling' : 'scheduling'
			const path = cycle.map(cycleName)
			err('loop in ' + where + ': ' + path.join(' -> '), cycle.find(n => n.loc)?.loc)
		}
		graph = prune(split, keep)
	}
}

// Specializing an if turns the merge into an unnamed VAR in each arm.
const cycleNames = {
	...operators,
	VAR: 'if', IF_THEN_ELSE: 'if', DELAY1_EXPR: 'delay1',
	MIN_EXPR: 'min', MAX_EXPR: 'max', ABS_EXPR: 'abs'
}

function cycleName({ name, op, type }) {
	if (op === 'CAST_EXPR')
		return type
	return name || cycleNames[op] || op
}

// A blocked node may be downstream of the cycle.
function findCycle(pending) {
	const seen = new Set()
	let node = pending.keys().next().value
	while (!seen.has(node)) {
		seen.add(node)
		node = pending.get(node).values().next().value
	}
	const path = [...seen, node]
	return path.slice(path.indexOf(node))
}

// Intersect the upstream and downstream sets to isolate one component.
function component(pending, dependents, start) {
	const upstream = new Set([start])
	for (const node of upstream)
		for (const input of pending.get(node))
			upstream.add(input)

	const group = new Set([start])
	for (const node of group)
		for (const user of dependents[node.id] || [])
			if (upstream.has(user))
				group.add(user)
	return group
}

// Group tests that select the same arm, including repeated negations.
function predicates(order) {
	const value = valueNumbers(order)
	const negations = []

	function predicate(s) {
		const key = value(s)
		return negations[key] || { key, inverted: false }
	}

	for (const node of order) {
		if (node.op !== 'NOT_EXPR')
			continue
		const { key, inverted } = predicate(node.inputs[0])
		negations[value(node.outputs[0])] = { key, inverted: !inverted }
	}
	return predicate
}

// Prefer a test that lets each arm start somewhere outside the cycle.
// The two starting values can belong to different merges.
function chooseTest(group, source, predicate, depth) {
	const ready = new Map()
	let first
	for (const node of group) {
		if (node.op !== 'IF_THEN_ELSE' || (node.guards?.length || 0) !== depth)
			continue
		const [test, left, right] = node.inputs
		if (group.has(source[test]))
			continue
		first ??= test

		const { key, inverted } = predicate(test)
		const arms = ready.get(key) || [false, false]
		if (!group.has(source[left]))
			arms[inverted ? 1 : 0] = true
		if (!group.has(source[right]))
			arms[inverted ? 0 : 1] = true
		if (arms[0] && arms[1])
			return test
		ready.set(key, arms)
	}
	return first
}

// Each arm gets its own order. Keep the original signal at the boundary
// so consumers outside the component, including state updates, stay put.
function specialize(graph, group, source, order) {
	let depth = Infinity
	for (const node of group)
		depth = Math.min(depth, node.guards?.length || 0)
	const predicate = predicates(order)
	const test = chooseTest(group, source, predicate, depth)
	if (test === undefined)
		return

	const pivot = predicate(test)
	const matches = s => predicate(s).key === pivot.key
	const sideFor = (s, side) => predicate(s).inverted === pivot.inverted ? side : 1 - side
	let nextSignal = source.length
	let nextNode = 0
	const nodes = []
	for (const node of graph.nodes) {
		nextNode = Math.max(nextNode, node.id + 1)
		if (!group.has(node))
			nodes.push(node)
	}

	function copyArm(side) {
		const signals = new Map()
		for (const node of group)
			signals.set(node.outputs[0], nextSignal++)
		const copy = s => signals.get(s) ?? s
		for (const node of group) {
			let { op, inputs, guards = [] } = node
			const path = guards.slice(0, depth)
			path.push([test, side])
			for (const [s, b] of guards.slice(depth))
				if (!matches(s))
					path.push([copy(s), b])

			if (op === 'IF_THEN_ELSE' && matches(inputs[0])) {
				const branch = sideFor(inputs[0], side)
				inputs = [inputs[1 + branch]]
				op = 'VAR'
			}
			nodes.push({
				...node, id: nextNode++, op, guards: path,
				inputs: inputs.map(copy), outputs: node.outputs.map(copy)
			})
		}
		return signals
	}

	const arms = [copyArm(0), copyArm(1)]
	for (const node of group) {
		// Preserve the port's name and ID if the merge folds.
		if (node.op === 'VAR') {
			nodes.push(node)
			continue
		}
		const s = node.outputs[0]
		const guard = node.guards?.slice(depth).find(([c]) => matches(c))
		const result = { ...node, op: 'IF_THEN_ELSE', inputs: [test, arms[0].get(s), arms[1].get(s)] }
		delete result.resetCall
		if (guard) {
			result.op = 'VAR'
			result.inputs = [arms[sideFor(...guard)].get(s)]
		}
		nodes.push(result)
	}
	return { ...graph, nodes }
}

module.exports = { resolveFeedback }
