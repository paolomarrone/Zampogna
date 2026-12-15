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

const { parseSource, expandIncludes } = require('./includes')
const { validate } = require('./semantics')
const { build, flatten } = require('./program')
const { prepare, prune } = require('./graph')
const { resolveFeedback } = require('./feedback')
const { reconstruct } = require('./reconstruct')
const { updateRates, controlDependencies, rateGuards } = require('./rates')
const { enabledPasses, simplify, eliminateCommonExpressions, sink } = require('./optimize')
const { generate, targets } = require('./codegen')

function buildGraph(source, options = {}) {
	if (typeof source !== 'string')
		throw new TypeError('Expected Ciaramella source text as the first argument')
	const tree = parseSource(source, options.filename)
	expandIncludes(tree, options)
	const scopes = validate(tree, options.bindings ?? {})
	if (options.debug) {
		console.log(tree)
		console.log(scopes.join(''))
	}
	return build(tree)
}

// Simplification and CSE only remove nodes or refer to earlier values.
function survivingNodes(graph, order) {
	const nodes = new Map(graph.nodes.map(n => [n.id, n]))
	return order.map(n => nodes.get(n.id)).filter(Boolean)
}

function plan(input, phase, enabled, state = []) {
	let { graph, order } = resolveFeedback(input, phase, state)
	const prepared = { ...graph, rates: updateRates(graph, order, state), schedule: order.map(n => n.id) }

	graph = simplify(prepared, order, enabled, state)
	if (graph !== prepared) {
		order = survivingNodes(graph, order)
		graph.rates = updateRates(graph, order, state)
	}

	// Sink first so CSE can share values moved into the same branch.
	const hasBranches = order.some(n => n.op === 'IF_THEN_ELSE')
	if (hasBranches && enabled.sink && phase === 'process') {
		graph = sink(graph, order)
		order = survivingNodes(graph, order)
	}
	if (enabled.cse) {
		const shared = eliminateCommonExpressions(graph, order, state)
		if (shared !== graph)
			order = survivingNodes(shared, order)
		graph = shared
	}

	if (hasBranches) {
		graph = prune(rateGuards(graph), state)
		const live = survivingNodes(graph, order)
		if (live.length !== order.length)
			graph.rates = updateRates(graph, live, state)
		order = reconstruct(graph, live, phase)
	}
	const optimized = { ...graph, schedule: order.map(n => n.id), controls: controlDependencies(graph) }
	return { prepared, optimized }
}

function inspect(flat, options = {}) {
	const enabled = enabledPasses(options.optimizations)
	const graphs = prepare(flat, options)
	const { state } = graphs
	const process = plan(graphs.process, 'process', enabled, state)
	const init = plan(graphs.init, 'init', enabled)
	return {
		prepared: { process: process.prepared, init: init.prepared, state },
		optimized: { process: process.optimized, init: init.optimized, state }
	}
}

function compileGraph(flat, target, options = {}) {
	const { optimized } = inspect(flat, options)
	if (options.debug)
		console.log(JSON.stringify(optimized, null, 2))
	return generate(target, optimized, options)
}

function compile(source, entry, target, options = {}) {
	const program = buildGraph(source, options)
	return compileGraph(flatten(program, entry), target, options)
}

module.exports = { targets, compile, buildGraph, flatten, inspect, compileGraph }
