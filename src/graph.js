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

// These indexes belong to a single pass. Rebuild them after rewiring.
function producers(graph) {
	const index = []
	for (const node of graph.nodes)
		for (const output of node.outputs)
			index[output] = node
	return index
}

function consumers(graph) {
	const index = []
	for (const node of graph.nodes)
		for (const input of node.inputs)
			(index[input] ??= []).push(node)
	return index
}

// Number identical expressions by their first output signal.
// Delays, reset calls and merges retain their own identity.
function valueNumbers(order) {
	const numbers = []
	const expressions = new Map()
	const value = s => numbers[s] ?? s

	for (const node of order) {
		const { op, inputs, outputs: [out] } = node
		if (op === 'VAR') {
			if (inputs.length)
				numbers[out] = value(inputs[0])
			continue
		}
		if (op === 'DELAY1_EXPR' || op === 'IF_THEN_ELSE' || node.resetCall !== undefined)
			continue

		const literal = op === 'EXTERNAL_FUNC_CALL' ? node.name : node.value
		const key = [op, literal, ...inputs.map(value)].join(':')
		if (!expressions.has(key))
			expressions.set(key, out)
		numbers[out] = expressions.get(key)
	}
	return value
}

// An if takes the condition, all then inputs and all else inputs.
function arms(node, i) {
	return [node.inputs[1 + i], node.inputs[1 + node.outputs.length + i]]
}

function armOutput(node, inputIndex) {
	return node.outputs[(inputIndex - 1) % node.outputs.length]
}

function ifVariable(users, signal) {
	const targets = users[signal]
	if (targets?.length !== 1 || targets[0].op !== 'VAR')
		throw new Error("Expected one variable per if output")
	return targets[0]
}

function initializeInputs(graph, inputs, initial, ids) {
	for (const name of Object.keys(initial))
		if (!inputs.has(name))
			throw new Error("Unknown input for initial value: " + name)

	for (const [name, node] of inputs) {
		const raw = Object.hasOwn(initial, name) ? initial[name] : 0
		const value = Number(raw)
		if (!Number.isFinite(value) || String(raw).trim() === '')
			throw new Error("Invalid initial value for " + name + ": " + raw)
		if (Object.is(value, -0)) {
			// JSON drops the sign of -0. Represent it as -(0), as in the source.
			const zero = ids.signal++
			graph.nodes.push({ id: ids.node++, op: 'NUMBER', inputs: [], outputs: [zero], value: 0 })
			node.op = 'UMINUS_EXPR'
			node.inputs = [zero]
		} else {
			node.op = 'NUMBER'
			node.value = value
		}
	}
}

function prepare(flat, { controls = [], initial = {} } = {}) {
	let process = { ...flat, nodes: [] }
	let init = { ...flat, inputs: [], outputs: [], nodes: [] }
	const initializers = new Map()
	let nextNode = 0
	for (const { initial: initializer, ...node } of flat.nodes) {
		nextNode = Math.max(nextNode, node.id + 1)
		// Copies of a reset call share its result across both graphs.
		if (node.op === 'EXTERNAL_FUNC_CALL' && !node.inputs.length)
			node.resetCall = node.id
		if (node.op === 'DELAY1_EXPR')
			initializers.set(node.outputs[0], node.inputs[0])

		process.nodes.push(node)
		const start = { ...node }
		if (initializer !== undefined)
			start.inputs = [initializer]
		init.nodes.push(start)
	}

	const source = producers(init)
	const inputs = new Map(flat.inputs.map(s => [source[s].name, source[s]]))
	for (const name of controls) {
		const node = inputs.get(name)
		if (!node)
			throw new Error("Unknown control input: " + name)
		const signal = node.outputs[0]
		initializers.set(signal, signal)
	}

	// Reserve IDs across both graphs before pruning either one.
	const ids = { node: nextNode, signal: source.length }
	initializeInputs(init, inputs, initial, ids)
	routeDelayUpdates(process.nodes, ids)
	process = normalize(process, ids)

	// Only live controls and delays need an initializer.
	const state = process.nodes.flatMap(n => n.outputs).filter(s => initializers.has(s))
	init.outputs = state.map(s => initializers.get(s))
	init = normalize(init, ids)
	liftInitializers(init)
	return { process, init, state }
}

function normalize(graph, ids) {
	graph = prune(graph)
	if (!needsNormalization(graph))
		return graph
	normalizeIfs(graph, ids)
	return prune(graph)
}

// Reset runs even for inactive branches. Keep conditionals inside the
// initializer, but remove the guards surrounding its declaration.
function liftInitializers(graph) {
	const source = producers(graph)
	for (const output of graph.outputs) {
		const node = source[output]
		if (!node.guards?.length)
			continue
		const outer = new Set(node.guards.map(([id]) => id))
		const pending = new Set([node])
		for (const n of pending) {
			if (!n.guards)
				continue
			const guards = n.guards.filter(([id]) => !outer.has(id))
			if (guards.length === n.guards.length)
				continue
			n.guards = guards
			for (const input of n.inputs)
				pending.add(source[input])
		}
	}
}

function addIfOutput(nodes, ids, node, left, right, source) {
	const output = ids.signal++
	const result = ids.signal++
	const split = 1 + node.outputs.length
	node.inputs = [...node.inputs.slice(0, split), left, ...node.inputs.slice(split), right]
	node.outputs = [...node.outputs, output]
	const variable = { id: ids.node++, op: 'VAR', inputs: [output], outputs: [result] }
	if (source?.name) {
		variable.name = source.name
		variable.instance = source.instance
		variable.origin = source.origin
	}
	if (node.guards)
		variable.guards = node.guards
	nodes.push(variable)
	return result
}

// Each enclosing if selects the next state or keeps the old one.
function routeDelayUpdates(nodes, ids) {
	const byId = new Map(nodes.map(n => [n.id, n]))
	for (const node of nodes) {
		if (node.op !== 'DELAY1_EXPR' || !node.guards?.length)
			continue
		const state = node.outputs[0]
		let next = node.inputs[0]
		for (let i = node.guards.length - 1; i >= 0; i--) {
			const [id, branch] = node.guards[i]
			const [left, right] = branch === 0 ? [next, state] : [state, next]
			next = addIfOutput(nodes, ids, byId.get(id), left, right)
		}
		delete node.guards
		node.inputs = [next]
	}
}

// Follow only the two arms of each live if output. A surviving output
// keeps its signal ID even if its position in the list changes.
function prune(graph, keep = []) {
	const source = producers(graph)
	const seen = new Set()
	const live = new Set()
	const nodes = []
	const pending = graph.outputs.concat(keep).map(signal => ({ signal })).reverse()
	while (pending.length) {
		const { signal, exit } = pending.pop()
		const node = source[signal]
		if (exit) {
			nodes.push(node)
			continue
		}
		if (live.has(signal))
			continue
		live.add(signal)
		const first = !seen.has(node)
		if (first) {
			seen.add(node)
			pending.push({ signal, exit: true })
		}
		if (node.op === 'IF_THEN_ELSE') {
			const [left, right] = arms(node, node.outputs.indexOf(signal))
			pending.push({ signal: right }, { signal: left })
			if (first)
				pending.push({ signal: node.inputs[0] })
		} else {
			for (let i = node.inputs.length - 1; i >= 0; i--)
				pending.push({ signal: node.inputs[i] })
		}
	}

	for (const [i, node] of nodes.entries()) {
		if (node.op !== 'IF_THEN_ELSE' || node.outputs.every(s => live.has(s)))
			continue
		const inputs = node.inputs.filter((_, j) => j === 0 || live.has(armOutput(node, j)))
		const outputs = node.outputs.filter(s => live.has(s))
		nodes[i] = { ...node, inputs, outputs }
	}
	return { ...graph, inputs: graph.inputs.filter(s => live.has(s)), nodes }
}

// Pruning visits dependencies before their users except on feedback paths.
function needsNormalization(graph) {
	if (!graph.nodes.some(n => n.op === 'IF_THEN_ELSE'))
		return false
	const source = producers(graph)
	const seen = new Set()
	for (const node of graph.nodes) {
		if (node.op !== 'DELAY1_EXPR')
			for (const s of node.inputs)
				if (source[s].op !== 'DELAY1_EXPR' && !seen.has(s))
					return true
		for (const s of node.outputs)
			seen.add(s)
	}
	return false
}

function normalizeIfs(graph, ids) {
	let source = producers(graph)
	let users = consumers(graph)
	const seen = new Set()
	const pending = graph.outputs.slice().reverse()
	while (pending.length) {
		const node = source[pending.pop()]
		if (seen.has(node))
			continue
		seen.add(node)
		if (node.op === 'IF_THEN_ELSE' && normalizeIf(graph, ids, node, source, users)) {
			source = producers(graph)
			users = consumers(graph)
		}
		for (let i = node.inputs.length - 1; i >= 0; i--)
			pending.push(node.inputs[i])
	}
}

// Follow paths from an if output back to an input of the same if.
// A delay breaks the dependency for the current sample.
function feedbackNodes(graph, node, source, users, variables) {
	const upstream = new Set(node.inputs.slice(1).map(s => source[s]))
	for (const n of upstream) {
		if (n === node || n.op === 'DELAY1_EXPR')
			continue
		for (const s of n.inputs)
			upstream.add(source[s])
	}

	const moved = new Set()
	if (!upstream.has(node))
		return moved
	const paths = new Set(variables.keys())
	for (const n of paths) {
		for (const s of n.outputs)
			for (const dest of users[s] || [])
				if (dest !== node && dest.op !== 'DELAY1_EXPR' && upstream.has(dest))
					paths.add(dest)
		if (variables.has(n) || n.guards?.some(([id]) => id === node.id))
			continue
		moved.add(n)
		if (n.op === 'IF_THEN_ELSE')
			for (const s of n.outputs)
				moved.add(ifVariable(users, s))
	}
	// A nested if moves together with its branches.
	const nested = new Set([...moved].map(n => n.id))
	for (const n of graph.nodes)
		if (n.guards?.some(([id]) => nested.has(id)))
			moved.add(n)
	return moved
}

// A branch can use its own value directly. Only outside users need a new if output.
function mergeFeedback(graph, ids, node, source, moved, elseSignals) {
	const merged = new Map()
	const elseValue = s => elseSignals.get(s) ?? s
	function merge(s) {
		if (!elseSignals.has(s))
			return s
		if (!merged.has(s))
			merged.set(s, addIfOutput(graph.nodes, ids, node, s, elseSignals.get(s), source[s]))
		return merged.get(s)
	}

	// Add merged outputs in order of first use in the source.
	const affected = graph.nodes.filter(n => !moved.has(n) && n.inputs.some(s => elseSignals.has(s)))
	for (const n of affected.sort((a, b) => a.id - b.id)) {
		const branch = n.guards?.find(([id]) => id === node.id)?.[1]
		if (n === node) {
			// A next-state value may feed an arm of the if directly.
			n.inputs = n.inputs.map((s, i) => i <= node.outputs.length ? s : elseValue(s))
		} else if (branch === 1)
			n.inputs = n.inputs.map(elseValue)
		else if (branch === undefined)
			n.inputs = n.inputs.map(merge)
	}
	graph.outputs = graph.outputs.map(merge)
}

// Keep the original feedback computations in the then arm and copy them into the else arm.
function normalizeIf(graph, ids, node, source, users) {
	const variables = new Map()
	for (const [i, signal] of node.outputs.entries())
		variables.set(ifVariable(users, signal), arms(node, i))
	const moved = feedbackNodes(graph, node, source, users, variables)
	if (!moved.size)
		return false

	const copies = new Map()
	const elseSignals = new Map()
	for (const n of moved) {
		const outputs = n.outputs.map(() => ids.signal++)
		copies.set(n.id, { ...n, id: ids.node++, outputs })
		for (const [i, s] of n.outputs.entries())
			elseSignals.set(s, outputs[i])
	}
	mergeFeedback(graph, ids, node, source, moved, elseSignals)

	const guards = node.guards || []
	for (const n of moved) {
		const copy = copies.get(n.id)
		const nested = (n.guards || []).filter(([id]) => copies.has(id))
		n.guards = [...guards, [node.id, 0], ...nested]
		copy.guards = [...guards, [node.id, 1], ...nested.map(([id, side]) => [copies.get(id).id, side])]
		copy.inputs = n.inputs.map(s => variables.get(source[s])?.[1] ?? elseSignals.get(s) ?? s)
		n.inputs = n.inputs.map(s => variables.get(source[s])?.[0] ?? s)
		if (n.op === 'VAR' && n.name) {
			n.name += '_b0'
			copy.name += '_c__b1'
		}
		graph.nodes.push(copy)
	}
	return true
}

module.exports = { prepare, producers, consumers, valueNumbers, arms, armOutput, ifVariable, prune }
