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

const { producers } = require('./graph')

function schedule(graph, phase) {
	const init = phase === 'init'
	const source = producers(graph)
	const roots = graph.outputs.map(s => source[s])
	// During processing a delay reads the old state. Schedule its update separately.
	if (!init)
		for (const node of graph.nodes)
			if (node.op === 'DELAY1_EXPR')
				roots.push(node)

	const order = []
	const done = new Set()
	const active = new Set()
	const stack = roots.reverse().map(node => ({ node }))
	while (stack.length) {
		const { node, exit } = stack.pop()
		if (exit) {
			active.delete(node)
			done.add(node)
			order.push(node)
			continue
		}
		if (done.has(node))
			continue
		if (active.has(node)) {
			const where = init ? 'init scheduling' : 'scheduling'
			const path = [...active, node].map(n => n.name || n.op)
			throw new Error("Found loop in " + where + ": " + path.join(' -> '))
		}
		active.add(node)
		stack.push({ node, exit: true })
		for (let i = node.inputs.length - 1; i >= 0; i--) {
			const input = source[node.inputs[i]]
			if (init || input.op !== 'DELAY1_EXPR')
				stack.push({ node: input })
		}
	}
	return order
}

module.exports = { schedule }
