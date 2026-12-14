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

const { producers, reads } = require('./graph')
const { rank } = require('./rates')

// Kahn's algorithm. A delay supplies its previous sample immediately,
// but its input still has to be scheduled for the state update.
function topological(graph, phase, ready = []) {
	const source = producers(graph)
	const dependents = []
	const pending = new Map()
	const order = []

	for (const node of graph.nodes) {
		const deps = new Set()
		for (const s of reads(node))
			if (phase === 'init' || source[s].op !== 'DELAY1_EXPR')
				deps.add(source[s])
		if (!deps.size) {
			ready.push(node)
			continue
		}
		pending.set(node, deps)
		for (const input of deps)
			(dependents[input.id] ??= []).push(node)
	}

	for (const node of ready) {
		order.push(node)
		for (const user of dependents[node.id] || []) {
			const deps = pending.get(user)
			deps.delete(node)
			if (!deps.size) {
				pending.delete(user)
				ready.push(user)
			}
		}
	}
	return { order, pending, source, dependents }
}

// Break ties by rate and enclosing tests. Both arms share a group so
// code generation can emit a single if.
function groupedQueue(rates) {
	const groups = new Map()
	const ready = []
	let sorted = true

	function push(node) {
		const path = [rank[rates[node.outputs[0]]]]
		for (const [test] of node.guards || [])
			path.push(test)
		if (node.op === 'IF_THEN_ELSE')
			path.push(node.inputs[0])

		const key = path.join('.')
		if (!groups.has(key))
			groups.set(key, { path, nodes: [] })
		const group = groups.get(key)
		if (!group.nodes.length) {
			if (ready.length && compareGroups(ready.at(-1), group) > 0)
				sorted = false
			ready.push(group)
		}
		group.nodes.push(node)
	}

	function* drain() {
		while (ready.length) {
			if (!sorted) {
				ready.sort(compareGroups)
				sorted = true
			}
			// Include nodes added to this group while draining it.
			const group = ready.pop()
			yield* group.nodes
			group.nodes.length = 0
		}
	}

	return { push, [Symbol.iterator]: drain }
}

// The next group is at the end of the array.
function compareGroups({ path: a }, { path: b }) {
	for (let i = 0; i < a.length && i < b.length; i++)
		if (a[i] !== b[i])
			return b[i] - a[i]
	return b.length - a.length
}

function schedule(graph, phase) {
	const { order, pending } = topological(graph, phase, groupedQueue(graph.rates))
	if (pending.size)
		throw new Error("Found loop after optimization in " + phase)
	return order
}

module.exports = { topological, schedule }
