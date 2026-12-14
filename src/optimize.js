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

const { producers, arms, prune } = require('./graph')

const passes = ['foldConstants', 'simplifyAlgebra', 'copyPropagation', 'constantBranches', 'cse']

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
	UMINUS_EXPR: a => -a,
	PLUS_EXPR: (a, b) => a + b,
	MINUS_EXPR: (a, b) => a - b,
	TIMES_EXPR: (a, b) => a * b,
	DIV_EXPR: (a, b) => a / b,
	EQUAL_EXPR: (a, b) => Number(a === b),
	NOTEQUAL_EXPR: (a, b) => Number(a !== b),
	LESS_EXPR: (a, b) => Number(a < b),
	LESSEQUAL_EXPR: (a, b) => Number(a <= b),
	GREATER_EXPR: (a, b) => Number(a > b),
	GREATEREQUAL_EXPR: (a, b) => Number(a >= b),
	NOT_EXPR: a => Number(!a),
	AND_EXPR: (a, b) => Number(Boolean(a && b)),
	OR_EXPR: (a, b) => Number(Boolean(a || b))
}

function fold(op, args) {
	const evaluate = operations[op]
	if (!evaluate || !args.every(Number.isFinite))
		return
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

// Both float and double targets must select the same arm.
function knownCondition(value) {
	return value !== undefined && Boolean(value) === Boolean(Math.fround(value))
}

// Resolve each substitution as we go, including chains of aliases.
function simplify(graph, order, options, keep) {
	const source = producers(graph)
	const outputs = new Set(graph.outputs)
	const constants = []
	const negated = []
	const replacements = new Map()
	const folded = new Map()
	const removed = new Set()
	const resolve = s => replacements.get(s) ?? s

	for (const node of order) {
		const { op } = node
		const output = node.outputs[0]
		if (op === 'NUMBER') {
			constants[output] = node.value
			continue
		}
		if (!node.inputs.length)
			continue
		const input = resolve(node.inputs[0])
		if (op === 'VAR') {
			constants[output] = constants[input]
			negated[output] = negated[input]
			if (options.copyPropagation && source[input].op === 'VAR' && !outputs.has(output))
				replacements.set(output, input)
			continue
		}
		if (op === 'IF_THEN_ELSE') {
			const condition = constants[input]
			if (options.constantBranches && knownCondition(condition)) {
				const side = condition ? 0 : 1
				for (const [i, s] of node.outputs.entries())
					replacements.set(s, resolve(arms(node, i)[side]))
				removed.add(node.id)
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
		if (!options.foldConstants)
			continue
		const value = fold(op, inputs.map(s => constants[s]))
		if (value !== undefined) {
			constants[output] = value
			folded.set(node.id, value)
		}
	}

	return rewrite(graph, keep, { replacements, folded, removed })
}

// Compare expressions by value, but rewire them to the first matching signal.
function findDuplicates(graph, order) {
	const values = new Map()
	const expressions = new Map()
	const replacements = new Map()
	const outputs = new Set(graph.outputs)
	const value = s => values.get(s) ?? s

	for (const node of order) {
		const { op, inputs, name } = node
		if (op === 'DELAY1_EXPR' || op === 'IF_THEN_ELSE' || node.resetCall !== undefined)
			continue

		const output = node.outputs[0]
		const args = inputs.map(value)
		if (op === 'VAR') {
			if (!inputs.length)
				continue
			// Look through aliases, but keep the names of public outputs.
			values.set(output, args[0])
			if (outputs.has(output))
				continue
		}

		const scope = node.guards?.at(-1)?.join('.')
		const literal = op === 'EXTERNAL_FUNC_CALL' ? name : node.value
		const key = [scope, graph.rates[output], op, literal, ...args].join(':')
		const first = expressions.get(key)
		if (first === undefined) {
			expressions.set(key, output)
			continue
		}
		values.set(output, value(first))
		replacements.set(output, first)
	}
	return replacements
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
		if (removed && node.guards?.some(([id]) => removed.has(id)))
			node = { ...node, guards: node.guards.filter(([id]) => !removed.has(id)) }
		return node
	})
	return prune({ ...graph, nodes, outputs: graph.outputs.map(replace) }, keep)
}

function eliminateCommonExpressions(graph, order, keep) {
	const replacements = findDuplicates(graph, order)
	const result = rewrite(graph, keep, { replacements })
	if (result === graph)
		return graph
	result.rates = {}
	for (const node of result.nodes)
		for (const s of node.outputs)
			result.rates[s] = graph.rates[s]
	return result
}

module.exports = { passes, enabledPasses, simplify, eliminateCommonExpressions }
