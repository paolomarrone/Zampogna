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
const { validate } = require('./extended_syntax')
const { ASTToGraph, optimize } = require('./graph')
const scheduler = require('./scheduler')
const functions = require('./functions')
const { generate } = require('./output_generation')

function compile(source, entry, target, options = {}) {
	const { controls = [], initial = {}, debug } = options
	functions.checkOptions(target, options)

	const tree = parseSource(source, options.filename)
	expandIncludes(tree, options)
	const scopes = validate(tree, options.bindings)
	if (debug) {
		console.log(tree)
		console.log(scopes.join(''))
	}

	const [graph, init] = ASTToGraph(tree, entry, controls, initial)
	const order = scheduler.schedule(graph)
	const schedule = optimize(graph, order)
	const initOrder = scheduler.scheduleInit(init)
	const initSchedule = optimize(init, initOrder)
	if (debug) {
		console.log(String(graph), String(init))
		console.log(schedule.map(String), initSchedule.map(String))
	}

	return generate(target, graph, init, schedule, initSchedule, options)
}

exports.compile = compile
