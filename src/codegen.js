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

const { producers, consumers } = require('./graph')
const { cachedOutputs } = require('./rates')
const bindings = require('./bindings')
const { identifiers, checkCHeaders } = require('./identifiers')
const { numbers } = require('./numeric')
const templates = require('./templates')

const languages = { C: 'C', cpp: 'cpp', VST2: 'cpp', tibia: 'C', MATLAB: 'MATLAB', js: 'js', d: 'd' }

// Bound nesting in the generated source for C compilers and JS engines.
const maxInlineDepth = 64

// Signal IDs are local to a graph. Keep code generation data separate.
function context(graph, phase) {
	const nodes = new Map(graph.nodes.map(n => [n.id, n]))
	const order = graph.schedule.map(id => nodes.get(id))
	const users = consumers(graph)
	const useCount = users.map(list => list.length)
	for (const s of graph.outputs)
		useCount[s] = (useCount[s] || 0) + 1

	const readsDelay = new Set()
	for (const node of order)
		if (node.op === 'DELAY1_EXPR')
			readsDelay.add(node.outputs[0])
	return {
		graph, phase, order, users, useCount, readsDelay,
		outputs:     new Set(graph.outputs),
		source:      producers(graph),
		cached:      cachedOutputs(graph),
		code:        [],
		inlineDepth: []
	}
}

function expressionFor(ctx, signal) {
	const code = ctx.code[signal]
	if (code === undefined)
		throw new Error('Missing expression for signal ' + signal)
	return code
}

function dependencies(ctx, node) {
	return ctx.graph.controls[node.id] || []
}

function sameControls(a, b) {
	return a.length === b.length && a.every((name, i) => name === b[i])
}

function isLocal(ctx, output) {
	const level = ctx.graph.rates[output]
	if (ctx.phase === 'init' || level === 'constant' || ctx.cached.has(output))
		return false
	if (ctx.outputs.has(output) && level !== 'audio')
		return false
	if (level === 'control') {
		const deps = dependencies(ctx, ctx.source[output])
		return (ctx.users[output] || []).every(n => sameControls(dependencies(ctx, n), deps))
	}
	return true
}

// A reset call can be shared by initialization and processing.
function resetCalls(run, reset) {
	const groups = new Map()
	for (const ctx of [run, reset]) {
		for (const node of ctx.order) {
			if (node.resetCall === undefined)
				continue
			if (!groups.has(node.resetCall))
				groups.set(node.resetCall, [])
			groups.get(node.resetCall).push({ ctx, node })
		}
	}
	return groups.values()
}

// Statements are either assignments or branches with two lists of statements.
function statementPrinter(target) {
	const matlab = target === 'MATLAB'
	const indent = matlab ? '  ' : target === 'd' ? '    ' : '\t'

	return function statement(stmt, depth) {
		if (!stmt.arms)
			return stmt + ';'

		const pad = indent.repeat(depth)
		// Binary expressions already have their outer parentheses.
		let { condition: test, arms } = stmt
		if (!arms[0].length) {
			test = (matlab ? '~(' : '!(') + test + ')'
			arms = [arms[1]]
		} else if (!arms[1]?.length)
			arms = [arms[0]]
		let text = 'if ' + (test.startsWith('(') ? test : '(' + test + ')')
		if (!matlab)
			text += ' {'
		for (const [i, arm] of arms.entries()) {
			if (i === 1)
				text += '\n' + pad + (matlab ? 'else' : '} else {')
			for (const child of arm)
				text += '\n' + pad + indent + statement(child, depth + 1)
		}
		return text + '\n' + pad + (matlab ? 'end' : '}')
	}
}

// Bind signal names first. A delay can feed an expression that occurs
// before its update in the schedule. Emit statements only after both
// schedules have been planned.
function buildProgram(target, { process, init, state }, options) {
	const c      = target === 'C'
	const cpp    = target === 'cpp'
	const d      = target === 'd'
	const js     = target === 'js'
	const matlab = target === 'MATLAB'

	const useBufferLocals = c || cpp
	const prefix          = js ? 'this.' : c ? 'instance->' : ''

	const run   = context(process, 'process')
	const reset = context(init, 'init')
	const nodes = run.order.concat(reset.order)

	const controls = process.inputs
		.filter(s => process.rates[s] === 'control')
		.map(s => run.source[s].name)
	const { symbols, headers, math }    = bindings.resolve(target, nodes, options)
	const { unique, control, parameter } = identifiers(target, process.name, controls, symbols)
	const numeric = numbers(target, unique, symbols)

	const program = {
		class_name: process.name,
		statement:  statementPrinter(target),
		helpers:    numeric.helpers,
		integers:   nodes.some(n => n.type === 'int'),
		headers, math,

		index:    unique('i'),
		nSamples: unique('nSamples'),
		firstRun: unique('firstRun'),
		params:   unique('params'),

		control, parameter,
		parameters: Object.create(null),
		defaults:   Object.create(null),
		fieldTypes: Object.create(null),

		control_inputs: controls,
		audio_inputs:   [],
		unused_inputs:  [],
		outputs:        process.outputs.map(s => unique(run.source[s].name + '_out_')),

		state: [],
		init:  [],
		reset: [],

		constant_rate: [],
		sampling_rate: [],
		controls_rate: [],
		audio_rate:    [],

		control_locals: [],
		delay_locals:   [],
		delay_updates:  [],
		output_updates: []
	}

	const index = matlab ? '(' + program.index + ')' : '[' + program.index + ']'

	const tracked      = new Map()
	const testLocals   = new Map()
	const guardedCalls = new Map()
	const delayFields  = []
	const writers      = []
	let serial = 0

	for (const s of process.inputs)
		bindInput(s)
	for (const calls of resetCalls(run, reset))
		planResetCall(calls)
	for (const ctx of [run, reset])
		for (const node of ctx.order)
			planNode(ctx, node)

	for (const write of writers)
		write()

	for (const [i, signal] of state.entries()) {
		const node    = run.source[signal]
		const initial = init.outputs[i]
		const value   = expressionFor(reset, initial)
		if (node.op === 'DELAY1_EXPR')
			program.reset.push(delayFields[signal] + ' = ' + value)
		else {
			initialize(control[node.name], node.type, value)
			// Control defaults are literals except for -0, represented as -(0).
			program.defaults[node.name] = reset.source[initial].value ?? 0
		}
	}
	for (const [i, s] of process.outputs.entries())
		program.output_updates.push(program.outputs[i] + index + ' = ' +
			numeric.cast('float', run.source[s].type, expressionFor(run, s)))

	program.controls_rate.sort((a, b) => a.controls.length - b.controls.length)
	program.tracked     = [...tracked.values()]
	program.test_locals = [...testLocals.values()]

	// Compare control bits so a change from +0 to -0 updates coefficients.
	if (tracked.size && (c || cpp)) {
		const header = c ? 'string.h' : 'cstring'
		if (!headers.includes(header))
			headers.unshift(header)
	}
	if (c)
		checkCHeaders(process.name, headers)
	return program

	// Ports and storage

	function bindInput(s) {
		const { name, type } = run.source[s]
		if (process.rates[s] === 'audio') {
			const input = unique(name)
			program.audio_inputs.push(input)
			if (!run.useCount[s])
				program.unused_inputs.push(input)
			run.code[s] = run.useCount[s] ? numeric.cast(type, 'float', input + index) : input + index
			return
		}

		const field = prefix + control[name]
		const param = { type }
		program.parameters[name] = param
		run.code[s] = field

		// Native setters convert once. JS and MATLAB receive raw values
		// directly, so convert those once per buffer.
		if (!js && !matlab) {
			param.read  = numeric.cast('float', type, field)
			param.write = numeric.cast(type, 'float', 'value')
		} else if (type !== 'float' && run.useCount[s]) {
			const local = unique(name + '_local')
			program.control_locals.push(local + ' = ' + numeric.cast(type, 'float', field))
			run.code[s] = local
		}
	}

	function initialize(name, type, value) {
		program.fieldTypes[name] = numeric.type(type)
		const left = cpp || d ? numeric.declaration(type, false) : prefix
		program.init.push(left + name + ' = ' + value)
	}

	function declare(name, type = 'float') {
		program.state.push(name)
		initialize(name, type, numeric.literal(0, type))
		return prefix + name
	}

	function variableName(ctx, node) {
		if (!node.name)
			return '_next_' + serial++
		let name = node.name
		if (node.instance !== 1)
			name += '_' + node.instance
		return ctx.phase === 'init' ? name + '_I' : name
	}

	// Statement placement and branches

	function statements(ctx, node) {
		const level = ctx.graph.rates[node.outputs[0]]
		if (level === 'constant')
			return program.constant_rate
		if (level === 'sampleRate')
			return program.sampling_rate
		if (level === 'control')
			return controlBody(dependencies(ctx, node))
		return program.audio_rate
	}

	function conditionFor(ctx, body, signal) {
		const condition = expressionFor(ctx, signal)
		if (!useBufferLocals || body !== program.audio_rate || ctx.graph.rates[signal] === 'audio')
			return condition

		// Output stores cannot alias a local, so the compiler can move the test out of the loop.
		if (!testLocals.has(signal))
			testLocals.set(signal, { local: unique('_test_' + testLocals.size), condition })
		return testLocals.get(signal).local
	}

	function arm(ctx, body, signal, side) {
		const test = ctx.source[signal]
		let last = body.at(-1)
		if (last?.test !== test) {
			last = { test, condition: conditionFor(ctx, body, signal), arms: [[], []] }
			body.push(last)
		}
		return last.arms[side]
	}

	function bodyFor(ctx, node, localName) {
		let body = statements(ctx, node)
		// Declare locals before the outermost if, even when reusing it.
		if (localName && !matlab) {
			const mutable = numeric.declaration(node.type, false)
			const test = node.guards?.[0]?.[0] ?? node.inputs[0]
			if (body.at(-1)?.test === ctx.source[test])
				body.splice(-1, 0, mutable + localName)
			else
				body.push(mutable + localName)
		}
		for (const [signal, side] of node.guards || [])
			body = arm(ctx, body, signal, side)
		return body
	}

	// Control changes and reset calls

	// Direct reads in the sample loop need no change tracking.
	function changeFlag(name) {
		if (!tracked.has(name)) {
			const { type } = program.parameters[name]
			tracked.set(name, {
				field: control[name],
				type: numeric.type(type),
				zero: numeric.literal(0, type),
				previous: unique(name + '_z1'),
				changed: unique(name + '_CHANGED')
			})
		}
		return prefix + tracked.get(name).changed
	}

	function controlBody(controls) {
		let group = program.controls_rate.find(g => sameControls(g.controls, controls))
		if (!group) {
			const condition = controls.map(changeFlag).join(' || ') || prefix + program.firstRun
			group = { controls, condition, stmts: [] }
			program.controls_rate.push(group)
		}
		return group.stmts
	}

	// Initialization and processing can select different arms. If all
	// uses are guarded, evaluate the call on the first arm that needs it.
	function planResetCall(calls) {
		const id = unique(process.name + '_extra_' + serial++)
		const value = declare(id)
		for (const { ctx, node } of calls)
			ctx.code[node.outputs[0]] = value
		const assign = value + ' = ' + numeric.expression(calls[0].node, [])
		if (calls.some(({ node }) => !node.guards?.length)) {
			controlBody([]).push(assign)
			return
		}

		const flag = declare(unique(id + '_ready'))
		controlBody([]).push(flag + ' = 0')
		for (const { node } of calls)
			guardedCalls.set(node, { condition: flag + ' == 0', arms: [[assign, flag + ' = 1']] })
	}

	// Node planning

	function planDelay(output, input) {
		const id = unique('_delayed_' + serial++)
		const type = run.source[output].type
		const field = declare(id, type)
		delayFields[output] = field

		// Locals let the compiler keep delay state in registers despite possible aliasing.
		const local = useBufferLocals ? unique(id + '_local') : null
		if (local)
			program.delay_locals.push({ field, local, type: numeric.type(type) })
		const dest = local || field
		run.code[output] = dest

		// Snapshot reads of old state before any delay is overwritten.
		const next = run.readsDelay.has(input) ? unique(id + '_next') : null
		writers.push(() => {
			const value = expressionFor(run, input)
			if (next)
				program.audio_rate.push(numeric.declaration(type, true) + next + ' = ' + value)
			program.delay_updates.push(dest + ' = ' + (next || value))
		})
	}

	function planIf(ctx, node) {
		const signal = node.outputs[0]
		const users = ctx.users[signal] || []
		const variable = ctx.useCount[signal] === 1 && users[0]?.op === 'VAR' ? users[0] : node
		const output = variable.outputs[0]
		const local = isLocal(ctx, output)
		const name = unique(variableName(ctx, variable))
		const dest = local ? name : declare(name, node.type)
		ctx.code[signal] = ctx.code[output] = dest
		writers.push(() => {
			const body = bodyFor(ctx, node, local && name)
			const [test, left, right] = node.inputs
			arm(ctx, body, test, 0).push(dest + ' = ' + expressionFor(ctx, left))
			arm(ctx, body, test, 1).push(dest + ' = ' + expressionFor(ctx, right))
		})
	}

	function planNode(ctx, node) {
		if (node.op === 'IF_THEN_ELSE')
			return planIf(ctx, node)

		const { inputs, op } = node
		const output = node.outputs[0]
		const call = guardedCalls.get(node)
		if (call)
			writers.push(() => bodyFor(ctx, node).push(call))
		if (ctx.code[output] !== undefined)
			return // Input, if result or shared reset call.

		const input = inputs[0]
		switch (op) {
			case 'NUMBER':
				ctx.code[output] = numeric.literal(node.value, node.type)
				return
			case 'UMINUS_EXPR':
				// Shared literals such as -0 must also work in C++ header initializers.
				if (node.type === 'float' && ctx.source[input].op === 'NUMBER') {
					ctx.code[output] = numeric.literal(-ctx.source[input].value)
					return
				}
				break
			case 'SAMPLERATE':
				ctx.code[output] = prefix + 'fs'
				return
			case 'DELAY1_EXPR':
				if (ctx.phase === 'init')
					writers.push(() => ctx.code[output] = expressionFor(ctx, input))
				else
					planDelay(output, input)
				return
			case 'VAR':
				// A shared coefficient already has storage across rate changes.
				if (ctx.cached.has(input) || ctx.source[input].op === 'NUMBER') {
					writers.push(() => ctx.code[output] = expressionFor(ctx, input))
					return
				}
				break
		}

		const level = ctx.graph.rates[output]
		const local = isLocal(ctx, output)
		const cache = ctx.cached.has(output) || (level === 'control' && !local)
		const depth = 1 + inputs.reduce((n, s) => Math.max(n, ctx.inlineDepth[s] || 0), 0)
		const publicOutput = ctx.phase === 'process' && ctx.outputs.has(output)

		const expr = () => numeric.expression(node, inputs.map(s => expressionFor(ctx, s)), ctx.source[input]?.type)
		if (!publicOutput && !cache && ctx.useCount[output] === 1 && depth < maxInlineDepth) {
			ctx.inlineDepth[output] = depth
			if (inputs.some(s => ctx.readsDelay.has(s)))
				ctx.readsDelay.add(output)
			writers.push(() => ctx.code[output] = expr())
			return
		}

		const suffix = ctx.phase === 'init' ? '_extraI_' : '_extra_'
		const id = unique(op === 'VAR' ? variableName(ctx, node) : process.name + suffix + serial++)
		const dest = local || level === 'constant' ? id : declare(id, node.type)
		ctx.code[output] = dest
		writers.push(() => {
			const guarded = local && node.guards?.length
			let left = dest
			if (local && !guarded)
				left = numeric.declaration(node.type, true) + dest
			else if (level === 'constant' && !js && !matlab)
				left = numeric.declaration(node.type, false) + dest
			bodyFor(ctx, node, guarded && dest).push(left + ' = ' + expr())
		})
	}
}

// Output files

function generate(target, graph, options) {
	if (!Object.hasOwn(languages, target))
		throw new Error('Unsupported target: ' + target)
	const language = languages[target]
	const program = buildProgram(language, graph, options)
	const name = program.class_name
	const files = []
	function file(filename, key) {
		const render = templates[key]
		if (!render)
			throw new Error('Missing template: ' + key + '.tmpl')
		const text = render(program).replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n')
		files.push({ name: filename, str: text.trim() + '\n' })
	}

	switch (language) {
		case 'C':
			file(name + '.h', 'c/processor.h')
			file(name + '.c', 'c/processor.c')
			break
		case 'cpp':
			file(name + '.h', 'cpp/processor.h')
			file(name + '.cpp', 'cpp/processor.cpp')
			break
		case 'MATLAB':
			file(name + '.m', 'matlab/processor.m')
			break
		case 'js':
			file('main.html', 'js/main.html')
			file('processor.js', 'js/processor.js')
			break
		case 'd':
			file('d_processor.d', 'd/processor.d')
			break
	}

	if (target === 'VST2') {
		file(name + '_vst2_wrapper.h', 'vst2/wrapper.h')
		file(name + '_vst2_wrapper.cpp', 'vst2/wrapper.cpp')
	}
	if (target === 'tibia') {
		file('plugin.h', 'tibia/plugin.h')
		file('product.json', 'tibia/product.json')
	}
	return files
}

exports.targets = Object.freeze(Object.keys(languages))
exports.generate = generate
