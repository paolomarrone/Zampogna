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

const { reads, producers } = require('./graph')

// Defer branch expressions until their first use. Traverse their inputs
// iteratively so a long chain inside an arm cannot exhaust the JS stack.
function place(order, inputs, source) {
	const stack = order.filter(node => !node.guards?.length).reverse()
	const visited = []
	const emitted = []
	const result = []
	while (stack.length) {
		const node = stack.pop()
		if (emitted[node.id])
			continue
		if (visited[node.id]) {
			result.push(node)
			emitted[node.id] = true
			continue
		}
		visited[node.id] = true
		stack.push(node)
		const deps = inputs[node.id]
		for (let i = deps.length - 1; i >= 0; i--)
			stack.push(source[deps[i]])
	}
	if (result.length !== order.length)
		throw new Error('Unreachable branch during reconstruction')
	return result
}

// Both arms belong to the same if. Extend an earlier group only when
// all operands are available there.
function reconstruct(graph, phase) {
	const source = producers(graph)
	const inputs = []
	for (const node of graph.nodes) {
		const deps = reads(node)
		inputs[node.id] = phase === 'init' ? deps : deps.filter(s => source[s].op !== 'DELAY1_EXPR')
	}
	const groups = []
	const last = new Map()
	const defined = []
	for (const node of place(graph.nodes, inputs, source)) {
		const out = node.outputs[0]
		const path = [graph.rates[out]]
		for (const [test] of node.guards || [])
			path.push(test)
		if (node.op === 'IF_THEN_ELSE')
			path.push(node.inputs[0])

		const key = path.join('.')
		let earliest = 0
		for (const s of inputs[node.id]) {
			if (defined[s] === undefined)
				throw new Error('Undefined signal during branch reconstruction: ' + s)
			earliest = Math.max(earliest, defined[s])
		}
		let index = last.get(key)
		if (index === undefined || index < earliest) {
			index = groups.length
			groups.push([])
			last.set(key, index)
		}
		groups[index].push(node)
		defined[out] = index
	}
	return groups.flat()
}

module.exports = { reconstruct }
