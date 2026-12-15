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

const { producers, operands } = require('./graph')

// Kahn's algorithm. A delay supplies its previous sample immediately,
// but its input still has to be scheduled for the state update.
function topological(graph, phase) {
	const source = producers(graph)
	const dependents = []
	const pending = new Map()
	const order = []

	for (const node of graph.nodes) {
		const deps = new Set()
		for (const s of operands(node))
			if (phase === 'init' || source[s].op !== 'DELAY1_EXPR')
				deps.add(source[s])
		if (!deps.size) {
			order.push(node)
			continue
		}
		pending.set(node, deps)
		for (const input of deps)
			(dependents[input.id] ??= []).push(node)
	}

	for (const node of order) {
		for (const user of dependents[node.id] || []) {
			const deps = pending.get(user)
			deps.delete(node)
			if (!deps.size) {
				pending.delete(user)
				order.push(user)
			}
		}
	}
	return { order, pending, source, dependents }
}

module.exports = { topological }
