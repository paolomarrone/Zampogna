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

const { validNumber, canTrap } = require('./semantics')

// These indexes belong to a single pass. Rebuild them after rewiring.
function producers(graph) {
	const index = []
	for (const node of graph.nodes)
		for (const output of node.outputs)
			index[output] = node
	return index
}

// A guarded operation also reads the signals that select its branch.
function reads(node) {
	return node.guards?.length ? node.inputs.concat(node.guards.map(([s]) => s)) : node.inputs
}

// The enclosing tests may exclude a zero divisor or an out-of-range cast.
function guardedInteger({ guards, type, op }) {
	return guards?.length && canTrap(op, type)
}

// A reset call needs its activation signal even when it has no arguments.
function operands(node) {
	return node.resetCall !== undefined || guardedInteger(node) ? reads(node) : node.inputs
}

function consumers(graph) {
	const index = []
	for (const node of graph.nodes)
		for (const input of reads(node))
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
		const key = [op, node.type, literal, ...inputs.map(value)].join(':')
		if (!expressions.has(key))
			expressions.set(key, out)
		numbers[out] = expressions.get(key)
	}
	return value
}

function commonPrefix(a, b) {
	let i = 0
	while (i < a.length && i < b.length && a[i][0] === b[i][0] && a[i][1] === b[i][1])
		i++
	return i
}

function initializeInputs(graph, inputs, initial, ids) {
	for (const name of Object.keys(initial))
		if (!inputs.has(name))
			throw new Error('Unknown input for initial value: ' + name)

	for (const [name, node] of inputs) {
		let raw = Object.hasOwn(initial, name) ? initial[name] : 0
		if (node.type === 'bool' && typeof raw === 'boolean')
			raw = Number(raw)
		const value = typeof raw === 'string' && raw.trim() ? Number(raw) : raw
		if (!validNumber(node.type, value))
			throw new Error('Invalid initial value for ' + name + ': ' + raw)
		if (node.type === 'float' && Object.is(value, -0)) {
			// JSON drops the sign of -0. Represent it as -(0), as in the source.
			const zero = ids.signal++
			graph.nodes.push({ id: ids.node++, op: 'NUMBER', type: 'float', inputs: [], outputs: [zero], value: 0 })
			node.op = 'UMINUS_EXPR'
			node.inputs = [zero]
		} else {
			node.op = 'NUMBER'
			node.value = value || 0
		}
	}
}

function prepare(flat, { controls = [], initial = {} } = {}) {
	if (!Array.isArray(controls))
		throw new TypeError('Expected controls to be an array of input names')
	if (!initial || typeof initial !== 'object' || Array.isArray(initial))
		throw new TypeError('Expected initial to be an object of input values')

	const process = { ...flat, nodes: [] }
	const init = { ...flat, inputs: [], outputs: [], nodes: [] }
	const initializers = new Map()
	const ids = { node: 0, signal: 0 }
	for (const node of flat.nodes) {
		ids.node = Math.max(ids.node, node.id + 1)
		for (const s of node.outputs)
			ids.signal = Math.max(ids.signal, s + 1)
	}

	for (const { initial, initialLoc, types, ...node } of flat.nodes) {
		if (node.op === 'EXTERNAL_FUNC_CALL' && !node.inputs.length)
			node.resetCall = node.id
		if (node.op === 'DELAY1_EXPR')
			initializers.set(node.outputs[0], node.inputs[0])

		// Split before making the two graphs so both keep the same IDs.
		for (const scalar of splitOutputs(node, types, ids)) {
			process.nodes.push(scalar)
			const reset = { ...scalar }
			if (initial !== undefined) {
				reset.inputs = [initial]
				if (initialLoc)
					reset.loc = initialLoc
			}
			init.nodes.push(reset)
		}
	}

	const source = producers(init)
	const inputs = new Map(flat.inputs.map(s => [source[s].name, source[s]]))
	for (const name of controls) {
		const node = inputs.get(name)
		if (!node)
			throw new Error('Unknown control input: ' + name)
		const signal = node.outputs[0]
		if (initializers.has(signal))
			throw new Error('Duplicate control: ' + name)
		initializers.set(signal, signal)
	}

	initializeInputs(init, inputs, initial, ids)
	routeDelayUpdates(process.nodes, ids)
	const live = prune(process)

	// Initialize every control and each surviving delay.
	const state = live.nodes.flatMap(n => n.outputs).filter(s => initializers.has(s))
	init.outputs = state.map(s => initializers.get(s))
	liftInitializers(init)
	return { process: live, init: prune(init), state }
}

// Each output has its own dependencies. Keep the signal IDs from flattening.
function splitOutputs(node, types, ids) {
	const width = node.outputs.length
	if (width === 1) {
		node.type = types[0]
		return [node]
	}
	const [condition, ...arms] = node.inputs
	return node.outputs.map((signal, i) => {
		const inputs = [condition, arms[i], arms[width + i]]
		return { ...node, type: types[i], id: i ? ids.node++ : node.id, inputs, outputs: [signal] }
	})
}

// Reset runs even for inactive branches. Strip only the enclosing prefix.
// A test inside the initializer can use the same condition again.
function liftInitializers(graph) {
	const source = producers(graph)
	const lifted = new Map()
	for (const output of graph.outputs) {
		const root = source[output]
		if (!root.guards?.length)
			continue
		const pending = new Set([root])
		for (const node of pending) {
			const guards = node.guards || []
			const i = commonPrefix(guards, root.guards)
			if (i <= (lifted.get(node) || 0))
				continue
			lifted.set(node, i)
			for (const input of node.inputs)
				pending.add(source[input])
		}
	}
	for (const [node, count] of lifted)
		node.guards = node.guards.slice(count)
}

// A delay reads its old value unconditionally. Only its update is guarded.
function routeDelayUpdates(nodes, ids) {
	for (const node of nodes) {
		if (node.op !== 'DELAY1_EXPR' || !node.guards?.length)
			continue
		const state = node.outputs[0]
		let next = node.inputs[0]
		for (let i = node.guards.length - 1; i >= 0; i--) {
			const [condition, branch] = node.guards[i]
			const inputs = branch === 0 ? [condition, next, state] : [condition, state, next]
			next = ids.signal++
			const merge = { id: ids.node++, op: 'IF_THEN_ELSE', type: node.type, inputs, outputs: [next] }
			if (i)
				merge.guards = node.guards.slice(0, i)
			nodes.push(merge)
		}
		delete node.guards
		node.inputs = [next]
	}
}

// Dropping an unused input would renumber the remaining channels or controls.
function prune(graph, state = []) {
	const source = producers(graph)
	const live = new Set(graph.outputs.concat(graph.inputs, state))
	for (const s of live)
		for (const input of reads(source[s]))
			live.add(input)
	const nodes = graph.nodes.filter(n => live.has(n.outputs[0]))
	return { ...graph, nodes }
}

module.exports = { prepare, producers, consumers, reads, operands, guardedInteger, valueNumbers, commonPrefix, prune }
