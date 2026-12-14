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

const { prune } = require('./graph')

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

function eliminateCommonExpressions(graph, order) {
	const replacements = findDuplicates(graph, order)
	if (!replacements.size)
		return graph

	const replace = s => replacements.get(s) ?? s
	const nodes = graph.nodes.map(node => {
		if (!node.inputs.some(s => replacements.has(s)))
			return node
		return { ...node, inputs: node.inputs.map(replace) }
	})
	const result = prune({ ...graph, nodes, outputs: graph.outputs.map(replace) })
	result.rates = {}
	for (const node of result.nodes)
		for (const s of node.outputs)
			result.rates[s] = graph.rates[s]
	return result
}

module.exports = { eliminateCommonExpressions }
