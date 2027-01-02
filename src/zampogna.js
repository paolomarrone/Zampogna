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
	const files = options.sourceMap ? new Map() : null
	const tree = parseSource(source, options.filename, files)
	expandIncludes(tree, options, files)
	const scopes = options.debug ? [] : null
	validate(tree, options.bindings ?? {}, scopes)
	if (options.debug) {
		console.log(tree)
		console.dir(scopes, { depth: 3 })
	}
	return build(tree, files)
}

function plan(input, phase, enabled, state, merged) {
	const { graph: source, order } = resolveFeedback(input, phase, state)

	// Each pass preserves dataflow order. Only the public graphs need source order.
	const sorted = { ...source, nodes: order }
	const rates = updateRates(sorted, state)
	const prepared = { ...source, rates, schedule: order.map(n => n.id) }

	const simplified = simplify(sorted, enabled, state)
	simplified.rates = simplified === sorted ? rates : updateRates(simplified, state)

	// Sink first so CSE can share values moved into the same branch.
	let graph = simplified
	const hasBranches = graph.nodes.some(n => n.op === 'IF_THEN_ELSE')
	if (hasBranches && enabled.sink && phase === 'process')
		graph = sink(graph)
	if (enabled.cse)
		graph = eliminateCommonExpressions(graph, state, merged)
	if (hasBranches)
		graph = prune(rateGuards(graph), state)
	if (graph.nodes.length !== simplified.nodes.length)
		graph.rates = updateRates(graph, state)

	const schedule = hasBranches ? reconstruct(graph, phase) : graph.nodes
	const live = new Map(graph.nodes.map(n => [n.id, n]))
	const optimized = {
		...graph,
		nodes: source.nodes.map(n => live.get(n.id)).filter(Boolean),
		schedule: schedule.map(n => n.id),
		controls: controlDependencies(graph)
	}
	return { prepared, optimized }
}

function inspect(flat, options = {}) {
	const enabled = enabledPasses(options.optimizations)
	const graphs = prepare(flat, options)
	const { state } = graphs
	const sourceMap = options.sourceMap ? { process: {}, init: {} } : null
	const process = plan(graphs.process, 'process', enabled, state, sourceMap?.process)
	const init = plan(graphs.init, 'init', enabled, [], sourceMap?.init)
	const result = {
		prepared: { process: process.prepared, init: init.prepared, state },
		optimized: { process: process.optimized, init: init.optimized, state }
	}
	if (sourceMap)
		result.sourceMap = sourceMap
	return result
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
