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

const { arms, armOutput, producers, consumers } = require('./graph')

const rank = { constant: 0, sampleRate: 1, control: 2, audio: 3 }

function fastest(rates, signals, rate = 'constant') {
	for (const s of signals)
		if (rank[rates[s]] > rank[rate])
			rate = rates[s]
	return rate
}

function updateRates(graph, order, state) {
	const source = producers(graph)
	const rates = {}
	const conditions = []
	for (const node of order)
		if (node.op === 'IF_THEN_ELSE')
			conditions[node.id] = node.inputs[0]

	// Input values and the previous sample's state are available before the schedule runs.
	for (const s of graph.inputs)
		rates[s] = 'audio'
	for (const s of state)
		rates[s] = source[s].op === 'DELAY1_EXPR' ? 'audio' : 'control'

	for (const node of order) {
		const { op, inputs, outputs } = node
		const output = outputs[0]
		if (rates[output] !== undefined)
			continue
		switch (op) {
			case 'SAMPLERATE':
				rates[output] = 'sampleRate'
				break
			case 'EXTERNAL_FUNC_CALL':
				// C static initializers cannot call functions.
				if (inputs.length)
					rates[output] = fastest(rates, inputs, 'sampleRate')
				else {
					// The first use of a reset call can depend on an audio sample.
					const guards = (node.guards || []).map(([id]) => conditions[id])
					rates[output] = fastest(rates, guards, 'control')
				}
				break
			case 'IF_THEN_ELSE': {
				const condition = fastest(rates, [inputs[0]], 'sampleRate')
				for (const [i, s] of outputs.entries())
					rates[s] = fastest(rates, arms(node, i), condition)
				break
			}
			default:
				rates[output] = fastest(rates, inputs)
		}
	}
	return rates
}

function controlDependencies(graph) {
	const source = producers(graph)
	const users = consumers(graph)
	const controls = {}
	for (const input of graph.inputs) {
		if (graph.rates[input] !== 'control')
			continue
		const reachable = new Set([source[input]])
		for (const node of reachable) {
			(controls[node.id] ??= []).push(source[input].name)
			for (const s of node.outputs)
				for (const user of users[s] || [])
					reachable.add(user)
		}
	}
	return controls
}

// Cache a signal when a faster operation needs its value between updates.
function cachedOutputs({ nodes, rates }) {
	const cached = new Set()
	for (const node of nodes) {
		const rate = fastest(rates, node.outputs)
		for (const [i, s] of node.inputs.entries()) {
			// The condition feeds all outputs, each arm input feeds just one.
			const use = node.op === 'IF_THEN_ELSE' && i ? rates[armOutput(node, i)] : rate
			if (rank[rates[s]] < rank[use])
				cached.add(s)
		}
	}
	return cached
}

module.exports = { updateRates, controlDependencies, cachedOutputs }
