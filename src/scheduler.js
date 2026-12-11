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

(function() {
	'use strict'

	function order(graph, init) {
		const roots = graph.output_ports.map(p => p.block)
		// During processing a delay reads the old state. Schedule its update separately.
		if (!init)
			for (const block of graph.blocks)
				if (block.operation === 'DELAY1_EXPR')
					roots.push(block)

		const result = []
		const done = new Set()
		const active = new Set()
		const stack = roots.reverse().map(block => ({ block }))
		while (stack.length) {
			const { block, exit } = stack.pop()
			if (exit) {
				active.delete(block)
				done.add(block)
				result.push(block)
				continue
			}
			if (done.has(block))
				continue
			if (active.has(block)) {
				const phase = init ? 'init scheduling' : 'scheduling'
				throw new Error("Found loop in " + phase + " at block: " + block + ". Stack: \n" + [...active].join('\n'))
			}
			active.add(block)
			stack.push({ block, exit: true })
			const inputs = graph.getInputBlocks(block)
			for (let i = inputs.length - 1; i >= 0; i--)
				if (init || inputs[i].operation !== 'DELAY1_EXPR')
					stack.push({ block: inputs[i] })
		}
		return result
	}

	exports.schedule = graph => order(graph, false)
	exports.scheduleInit = graph => order(graph, true)

}())
