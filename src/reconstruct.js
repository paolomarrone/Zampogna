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

// A value may precede the condition that selects it in the flat order.
// Move it just before the first use outside its branch, innermost first.
function place(order, inputs) {
	let depth = 0
	for (const node of order)
		depth = Math.max(depth, node.guards?.length || 0)

	for (; depth; depth--) {
		const first = []
		const groups = []
		for (let i = order.length - 1; i >= 0; i--) {
			const node = order[i]
			const guarded = node.guards?.length >= depth
			const at = guarded ? first[node.outputs[0]] ?? i : i
			;(groups[at] ??= []).push(node)
			for (const s of inputs[node.id])
				first[s] = Math.min(first[s] ?? at, at)
		}
		order = groups.flatMap(group => group.reverse())
	}
	return order
}

// Both arms belong to the same if. Extend an earlier group only when
// all operands are available there.
function reconstruct(graph, order, phase) {
	const source = producers(graph)
	const inputs = []
	for (const node of order)
		inputs[node.id] = reads(node)
	const groups = []
	const last = new Map()
	const defined = []
	for (const node of place(order, inputs)) {
		const out = node.outputs[0]
		const path = [graph.rates[out]]
		for (const [test] of node.guards || [])
			path.push(test)
		if (node.op === 'IF_THEN_ELSE')
			path.push(node.inputs[0])

		const key = path.join('.')
		let earliest = 0
		for (const s of inputs[node.id]) {
			if (phase === 'process' && source[s].op === 'DELAY1_EXPR')
				continue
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
