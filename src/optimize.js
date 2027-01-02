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

const { validNumber, err } = require('./semantics')
const { producers, valueNumbers, commonPrefix, prune } = require('./graph')

const passes = ['foldConstants', 'simplifyAlgebra', 'copyPropagation', 'constantBranches', 'cse', 'sink']

// A list selects passes. An object overrides the defaults.
function enabledPasses(options = {}) {
	if (typeof options === 'boolean')
		options = options ? passes : []
	if (!options || typeof options !== 'object')
		throw new Error('Expected optimizations to be a boolean, a list or an object')
	const list = Array.isArray(options)
	const enabled = Object.fromEntries(passes.map(name => [name, !list]))
	const overrides = list ? options.map(name => [name, true]) : Object.entries(options)
	for (const [name, value] of overrides) {
		if (!passes.includes(name))
			throw new Error('Unknown optimization: ' + name)
		if (typeof value !== 'boolean')
			throw new Error('Expected a boolean for optimization: ' + name)
		enabled[name] = value
	}
	return enabled
}

const operations = {
	UMINUS_EXPR:        a => -a,
	PLUS_EXPR:          (a, b) => a + b,
	MINUS_EXPR:         (a, b) => a - b,
	TIMES_EXPR:         (a, b) => a * b,
	DIV_EXPR:           (a, b) => a / b,
	MOD_EXPR:           (a, b) => a % b,
	MIN_EXPR:           Math.min,
	MAX_EXPR:           Math.max,
	ABS_EXPR:           Math.abs,
	EQUAL_EXPR:         (a, b) => Number(a === b),
	NOTEQUAL_EXPR:      (a, b) => Number(a !== b),
	LESS_EXPR:          (a, b) => Number(a < b),
	LESSEQUAL_EXPR:     (a, b) => Number(a <= b),
	GREATER_EXPR:       (a, b) => Number(a > b),
	GREATEREQUAL_EXPR:  (a, b) => Number(a >= b),
	NOT_EXPR:           a => Number(!a),
	AND_EXPR:           (a, b) => Number(Boolean(a && b)),
	OR_EXPR:            (a, b) => Number(Boolean(a || b))
}

function cast(type, value, loc) {
	if (type === 'bool')
		return Number(value !== 0)
	if (type === 'int') {
		const n = Math.trunc(value)
		if (!validNumber('int', n))
			err('constant out of range for int: ' + value, loc)
		return n | 0
	}
	return Math.fround(value)
}

function evaluateConstant({ op, type, loc }, args, inputType) {
	if (type === 'int' && (op === 'DIV_EXPR' || op === 'MOD_EXPR')) {
		if (args[1] === 0)
			err('integer division by zero', loc)
		if (args[0] === -2147483648 && args[1] === -1)
			err('integer division overflow', loc)
	}
	if (!args.every(Number.isFinite))
		return
	if (op === 'CAST_EXPR') {
		const x = args[0]
		if (inputType === type)
			return x
		const result = cast(type, x, loc)
		// Near a boundary the float and double targets can disagree.
		if (inputType !== 'float' || result === cast(type, Math.fround(x), loc))
			return result
		return
	}
	const evaluate = operations[op]
	if (!evaluate)
		return
	if (inputType === 'int') {
		// Truncate quotients and wrap arithmetic to 32 bits.
		if (op === 'TIMES_EXPR')
			return Math.imul(...args)
		return evaluate(...args) | 0
	}
	const value = evaluate(...args)
	// JSON loses negative zero. A single graph must also work for float targets.
	const rounded = Math.fround(value)
	if (!Number.isFinite(rounded) || Object.is(value, -0))
		return
	const single = evaluate(...args.map(Math.fround))
	if (Object.is(rounded, Math.fround(single)))
		return value
}

function identity(op, [a, b], constants, negated) {
	if (op === 'UMINUS_EXPR')
		return negated[a]
	if (op === 'TIMES_EXPR' && constants[a] === 1)
		return b
	if ((op === 'TIMES_EXPR' || op === 'DIV_EXPR') && constants[b] === 1)
		return a
	// Adding zero can change the sign of -0.
	if (op === 'MINUS_EXPR' && Object.is(constants[b], 0))
		return a
}

// Resolve each substitution as we go, including chains of aliases.
function simplify(graph, options, keep) {
	const source = producers(graph)
	const outputs = new Set(graph.outputs)

	// Diagnostics use every known value. Rewrites may only use constants
	// present in the graph or introduced by an enabled pass.
	const known     = []
	const constants = []
	const negated   = []

	const replacements = new Map()
	const folded       = new Map()
	const removed      = new Set()
	const resolve      = s => replacements.get(s) ?? s

	for (const node of graph.nodes) {
		const { op } = node
		const output = node.outputs[0]
		if (op === 'NUMBER') {
			known[output] = constants[output] = node.value
			continue
		}
		if (!node.inputs.length)
			continue
		const input = resolve(node.inputs[0])
		if (op === 'VAR') {
			known[output]     = known[input]
			constants[output] = constants[input]
			negated[output]   = negated[input]
			if (options.copyPropagation && source[input].op === 'VAR' && !outputs.has(output))
				replacements.set(output, input)
			continue
		}
		if (op === 'IF_THEN_ELSE') {
			if (known[input] === undefined)
				continue
			const selected = resolve(node.inputs[known[input] ? 1 : 2])
			known[output] = known[selected]
			if (options.constantBranches && constants[input] !== undefined) {
				replacements.set(output, selected)
				removed.add(node.inputs[0])
			}
			continue
		}
		const inputs = node.inputs.map(resolve)
		if (options.simplifyAlgebra) {
			if (op === 'UMINUS_EXPR')
				negated[output] = input
			const same = identity(op, inputs, constants, negated)
			if (same !== undefined) {
				replacements.set(output, same)
				continue
			}
		}
		// A guard can rule out invalid operands, e.g. a zero divisor at reset.
		if (node.guards?.some(([s, side]) => known[resolve(s)] === side))
			continue
		const value = evaluateConstant(node, inputs.map(s => known[s]), source[input].type)
		if (value === undefined)
			continue
		known[output] = value
		if (options.foldConstants && inputs.every(s => constants[s] !== undefined)) {
			constants[output] = value
			folded.set(node.id, value)
		}
	}

	return rewrite(graph, keep, { replacements, folded, removed })
}

// Equal values can share storage only within the same branch and rate.
function eliminateCommonExpressions(graph, keep, merged) {
	const value = valueNumbers(graph.nodes)
	const outputs = new Set(graph.outputs)
	const first = new Map()
	const replacements = new Map()

	for (const node of graph.nodes) {
		const output = node.outputs[0]
		if (node.op === 'VAR' && (!node.inputs.length || outputs.has(output)))
			continue
		const key = [node.guards?.join('.'), graph.rates[output], node.op, value(output)].join(':')
		const previous = first.get(key)
		if (!previous) {
			first.set(key, node)
			continue
		}
		replacements.set(output, previous.outputs[0])
		if (merged)
			(merged[previous.id] ??= [previous.id]).push(node.id)
	}
	return rewrite(graph, keep, { replacements })
}

function rewrite(graph, keep, { replacements, folded, removed }) {
	if (!replacements.size && !folded?.size)
		return graph

	const replace = s => replacements.get(s) ?? s
	const nodes = graph.nodes.map(node => {
		if (folded?.has(node.id))
			node = { ...node, op: 'NUMBER', inputs: [], value: folded.get(node.id) }
		else if (node.inputs.some(s => replacements.has(s)))
			node = { ...node, inputs: node.inputs.map(replace) }
		// Selected arms now execute in the enclosing scope.
		if (node.guards?.length) {
			const guards = node.guards.filter(([s]) => !removed?.has(s)).map(([s, b]) => [replace(s), b])
			node = { ...node, guards }
		}
		return node
	})
	return prune({ ...graph, nodes, outputs: graph.outputs.map(replace) }, keep)
}

// Keep the tests required by every use, even after feedback specialization
// has placed the same computation under two different outer branches.
function sink(graph) {
	const source = producers(graph)
	const need = []
	const moved = new Map()
	for (const s of graph.outputs)
		need[s] = []

	function normalizeTest([s, side]) {
		while (source[s].op === 'NOT_EXPR') {
			s = source[s].inputs[0]
			side = 1 - side
		}
		return [s, side]
	}

	// The paths (a, b) and (!a, b) still agree on b.
	function shared(a, b) {
		const n = commonPrefix(a, b)
		if (n === a.length)
			return a
		if (n === b.length)
			return b
		const remaining = [new Set(), new Set()]
		for (const guard of b) {
			const [test, side] = normalizeTest(guard)
			remaining[side].add(test)
		}

		// Keep the original selectors in the common prefix. Match each test once.
		const path = []
		for (let i = 0; i < a.length; i++) {
			const [test, side] = normalizeTest(a[i])
			if (remaining[side].delete(test))
				path.push(i < n ? a[i] : [test, side])
		}
		return path
	}

	function use(s, path) {
		need[s] = need[s] ? shared(need[s], path) : path
	}

	for (let i = graph.nodes.length - 1; i >= 0; i--) {
		const node = graph.nodes[i]
		const { op, inputs, outputs: [out] } = node
		const movable = graph.rates[out] === 'audio' && inputs.length && op !== 'DELAY1_EXPR'
		const guards = (movable ? need[out] : node.guards) || []
		if (movable && (guards.length || node.guards?.length))
			moved.set(node, { ...node, guards })

		if (op === 'IF_THEN_ELSE') {
			const [test, left, right] = inputs
			use(test, guards)
			use(left, [...guards, [test, 0]])
			use(right, [...guards, [test, 1]])
		} else
			for (const s of inputs)
				use(s, guards)
		if (node.resetCall !== undefined)
			guards.forEach(([s], j) => use(s, guards.slice(0, j)))
	}

	if (!moved.size)
		return graph
	return { ...graph, nodes: graph.nodes.map(n => moved.get(n) || n) }
}

module.exports = { passes, enabledPasses, simplify, eliminateCommonExpressions, sink }
