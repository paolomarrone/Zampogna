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

const { producers, consumers, reads } = require('./graph')

const rank = { constant: 0, sampleRate: 1, control: 2, audio: 3 }

function fastest(rates, signals, rate = 'constant') {
	for (const s of signals)
		if (rank[rates[s]] > rank[rate])
			rate = rates[s]
	return rate
}

function updateRates(graph, state) {
	const source = producers(graph)
	const rates = {}

	// Input values and the previous sample's state are available before the schedule runs.
	for (const s of graph.inputs)
		rates[s] = 'audio'
	for (const s of state)
		rates[s] = source[s].op === 'DELAY1_EXPR' ? 'audio' : 'control'

	for (const node of graph.nodes) {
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
				// A reset call follows the rate of its enclosing tests.
				rates[output] = inputs.length
					? fastest(rates, inputs, 'sampleRate')
					: fastest(rates, reads(node), 'control')
				break
			case 'CAST_EXPR':
			case 'DIV_EXPR':
			case 'MOD_EXPR':
				// Integer conversions and division may need a runtime helper.
				rates[output] = fastest(rates, inputs, node.type === 'int' ? 'sampleRate' : 'constant')
				break
			case 'MIN_EXPR':
			case 'MAX_EXPR':
			case 'ABS_EXPR':
			case 'IF_THEN_ELSE':
				rates[output] = fastest(rates, inputs, 'sampleRate')
				break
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

// A coefficient computed outside the sample loop cannot depend on a
// per-sample test. Keep only the tests available in its own phase.
function rateGuards(graph) {
	const { rates } = graph
	const nodes = graph.nodes.map(node => {
		if (!node.guards?.length)
			return node
		const level = rates[node.outputs[0]]
		const guards = node.guards.filter(([s]) => level !== 'constant' && rank[rates[s]] <= rank[level])
		return guards.length === node.guards.length ? node : { ...node, guards }
	})
	return { ...graph, nodes }
}

// Cache a signal when a faster operation needs its value between updates.
function cachedOutputs({ nodes, rates }) {
	const cached = new Set()
	for (const node of nodes) {
		const level = rates[node.outputs[0]]
		for (const s of reads(node))
			if (rank[rates[s]] < rank[level])
				cached.add(s)
	}
	return cached
}

module.exports = { updateRates, controlDependencies, cachedOutputs, rateGuards, rank }
