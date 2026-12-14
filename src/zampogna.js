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
const { prepare } = require('./graph')
const { resolveFeedback } = require('./feedback')
const { schedule } = require('./scheduler')
const { updateRates, controlDependencies, rateGuards } = require('./rates')
const { enabledPasses, simplify, eliminateCommonExpressions, sink } = require('./optimize')
const bindings = require('./bindings')
const { generate } = require('./codegen')

function buildGraph(source, options = {}) {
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
	// Keep the processor interface and the reset of inactive delays intact.
	const keep = input.inputs.concat(state)
	let { graph, order } = resolveFeedback(input, phase, keep)
	const prepared = { ...graph, rates: updateRates(graph, order, state) }

	graph = simplify(prepared, order, enabled, keep)
	if (graph !== prepared) {
		order = survivingNodes(graph, order)
		graph.rates = updateRates(graph, order, state)
	}
	if (enabled.cse) {
		const shared = eliminateCommonExpressions(graph, order, keep)
		if (shared !== graph)
			order = survivingNodes(shared, order)
		graph = shared
	}

	// Moving a node into a branch adds a dependency on its selector.
	if (order.some(n => n.op === 'IF_THEN_ELSE')) {
		if (enabled.sink && phase === 'process')
			graph = sink(graph, order)
		graph = rateGuards(graph)
		order = schedule(graph, phase)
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
	bindings.checkOptions(target, options)
	const { optimized } = inspect(flat, options)
	if (options.debug)
		console.log(JSON.stringify(optimized, null, 2))
	return generate(target, optimized, options)
}

function compile(source, entry, target, options = {}) {
	const program = buildGraph(source, options)
	return compileGraph(flatten(program, entry), target, options)
}

module.exports = { compile, buildGraph, flatten, inspect, compileGraph }
