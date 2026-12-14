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
const { schedule } = require('./scheduler')
const { updateRates, controlDependencies } = require('./rates')
const { enabledPasses, simplify, eliminateCommonExpressions } = require('./optimize')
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

function plan(graph, phase, enabled, state = []) {
	let order = schedule(graph, phase)
	const prepared = { ...graph, rates: updateRates(graph, order, state) }
	let optimized = prepared

	// Keep the processor interface and the reset of inactive delays intact.
	const keep = graph.inputs.concat(state)
	const simplified = simplify(graph, order, enabled, keep)
	if (simplified !== graph) {
		const nodes = new Map(simplified.nodes.map(n => [n.id, n]))
		order = order.map(n => nodes.get(n.id)).filter(Boolean)
		optimized = { ...simplified, rates: updateRates(simplified, order, state) }
	}
	if (enabled.cse)
		optimized = eliminateCommonExpressions(optimized, order, keep)

	// Each common expression precedes its copies in the original order.
	const live = new Set(optimized.nodes.map(n => n.id))
	const ids = order.map(n => n.id).filter(id => live.has(id))
	return {
		prepared,
		optimized: { ...optimized, schedule: ids, controls: controlDependencies(optimized) }
	}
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
