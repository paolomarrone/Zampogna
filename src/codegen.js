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

const { producers, consumers, arms, ifVariable } = require('./graph')
const { cachedOutputs } = require('./rates')
const bindings = require('./bindings')
const { identifiers } = require('./identifiers')
const templates = require('./templates')

function getNumber(target, n) {
	const single = target !== 'MATLAB' && target !== 'js'
	const value = single ? Math.fround(n) : n
	if (!Number.isFinite(value))
		throw new Error("Invalid number: " + n)
	if (Object.is(value, -0))
		return single ? '-0.0f' : '-0'
	if (!single)
		return String(value)

	// Round to float before printing, then keep just enough digits to read it back.
	let digits = 1
	let decimal
	do {
		decimal = Number(value.toPrecision(digits++))
	} while (Math.fround(decimal) !== value)
	const text = String(decimal)
	return text + (/[.e]/.test(text) ? 'f' : '.0f')
}

const binaryOperators = {
	PLUS_EXPR: '+', MINUS_EXPR: '-', TIMES_EXPR: '*', DIV_EXPR: '/',
	OR_EXPR: '||', AND_EXPR: '&&', EQUAL_EXPR: '==', NOTEQUAL_EXPR: '!=',
	LESS_EXPR: '<', LESSEQUAL_EXPR: '<=', GREATER_EXPR: '>', GREATEREQUAL_EXPR: '>='
}

// Bound nesting in the generated source for C compilers and JS engines.
const maxInlineDepth = 64

// Signal IDs are local to a graph. Keep code generation data separate.
function context(graph) {
	const nodes = new Map(graph.nodes.map(n => [n.id, n]))
	const order = graph.schedule.map(id => nodes.get(id))
	const users = consumers(graph)
	const useCount = users.map(list => list.length)
	for (const s of graph.outputs)
		useCount[s] = (useCount[s] || 0) + 1

	const branches = new Map()
	const controlGuards = new Set()
	const readsDelay = new Set()
	for (const node of order) {
		if (node.op === 'DELAY1_EXPR')
			readsDelay.add(node.outputs[0])
		if (node.resetCall !== undefined && graph.rates[node.outputs[0]] === 'control')
			for (const [id] of node.guards || [])
				controlGuards.add(id)
		if (node.op !== 'IF_THEN_ELSE')
			continue
		const levels = new Map()
		// A guarded call still needs its condition when all outputs are audio.
		if (controlGuards.has(node.id))
			levels.set('control', { arms: [[], []], indices: [] })
		for (const [i, signal] of node.outputs.entries()) {
			const rate = graph.rates[signal]
			if (!levels.has(rate))
				levels.set(rate, { arms: [[], []], indices: [] })
			levels.get(rate).indices.push(i)
		}
		branches.set(node.id, levels)
	}
	return {
		graph, order, users, useCount, branches, readsDelay,
		source: producers(graph),
		cached: cachedOutputs(graph),
		code: [],
		inlineDepth: []
	}
}

function expressionFor(ctx, signal) {
	const code = ctx.code[signal]
	if (code === undefined)
		throw new Error("Missing expression for signal " + signal)
	return code
}

// A slower expression can be shared outside a faster branch.
function branchBody(ctx, node, level) {
	const guards = node.guards || []
	for (let i = guards.length - 1; i >= 0; i--) {
		const [id, branch] = guards[i]
		const group = ctx.branches.get(id)?.get(level)
		if (group)
			return group.arms[branch]
	}
}

function dependencies(ctx, node) {
	// A control-rate branch executes with the outermost enclosing if.
	for (const [id] of node.guards || [])
		if (ctx.branches.get(id)?.has('control'))
			return ctx.graph.controls[id] || []
	return ctx.graph.controls[node.id] || []
}

function sameControls(a, b) {
	return a.length === b.length && a.every((name, i) => name === b[i])
}

function generate(target, { process, init, state }, options) {
	const matlab = target === 'MATLAB'
	const js = target === 'js'
	const constType = matlab ? '' : js ? 'const ' : 'const float '
	const mutable = matlab ? '' : js ? 'let ' : 'float '
	const indent = matlab ? '  ' : target === 'd' ? '    ' : '\t'
	const prefix = js ? 'this.' : ['C', 'yaaaeapa'].includes(target) ? 'instance->' : ''
	const run = context(process)
	const reset = context(init)
	const outputs = new Set(process.outputs)

	const controls = process.inputs.filter(s => process.rates[s] === 'control').map(s => run.source[s].name)
	const { symbols, headers, math } = bindings.resolve(target, run.order.concat(reset.order), options)
	const { unique, control } = identifiers(target, process.name, controls, symbols)
	const audio = new Map()
	for (const s of process.inputs)
		if (process.rates[s] === 'audio')
			audio.set(s, unique(run.source[s].name))

	const program = {
		statement,
		control,
		defaults: Object.create(null),
		headers,
		math,
		index: unique('i'),
		nSamples: unique('nSamples'),
		firstRun: unique('firstRun'),
		params: unique('params'),
		previous: Object.fromEntries(controls.map(c => [c, unique(c + '_z1')])),
		changed: Object.fromEntries(controls.map(c => [c, unique(c + '_CHANGED')])),
		class_name: process.name,
		control_inputs: controls,
		audio_inputs: [...audio.values()],
		outputs: process.outputs.map(s => unique(run.source[s].name + '_out_')),
		state: [],
		init: [],
		reset: [],
		constant_rate: [],
		sampling_rate: [],
		controls_rate: [],
		audio_rate: [],
		delay_updates: [],
		output_updates: []
	}
	const index = matlab ? '(' + program.index + ')' : '[' + program.index + ']'
	let serial = 0

	for (const s of process.inputs)
		run.code[s] = audio.has(s) ? audio.get(s) + index : prefix + control[run.source[s].name]

	const resetCalls = new Map()
	for (const ctx of [run, reset]) {
		for (const node of ctx.order) {
			if (node.resetCall === undefined)
				continue
			if (!resetCalls.has(node.resetCall))
				resetCalls.set(node.resetCall, [])
			resetCalls.get(node.resetCall).push({ ctx, node })
		}
	}
	for (const calls of resetCalls.values()) {
		const { ctx, node } = calls[0]
		if (calls.length > 1 || ctx.graph.rates[node.outputs[0]] === 'audio' || dependencies(ctx, node).length)
			emitResetCall(calls)
	}

	// In a feedback loop a delay can be read before its update is scheduled.
	// Bind all state and variable names before rendering expressions.
	const writers = []
	for (const ctx of [run, reset])
		for (const node of ctx.order)
			planNode(ctx, node)
	for (const write of writers)
		write()

	for (const [i, signal] of state.entries()) {
		const node = run.source[signal]
		const value = expressionFor(reset, init.outputs[i])
		if (node.op === 'DELAY1_EXPR')
			program.reset.push(expressionFor(run, signal) + ' = ' + value)
		else
			program.defaults[node.name] = value
	}
	for (const name of controls)
		program.init.push(prefix + control[name] + ' = ' + program.defaults[name])
	for (const [i, s] of process.outputs.entries())
		program.output_updates.push(program.outputs[i] + index + ' = ' + expressionFor(run, s))

	program.controls_rate.sort((a, b) => a.controls.length - b.controls.length)
	return renderFiles(target, program)

	function declare(name) {
		program.state.push(name)
		program.init.push(prefix + name + ' = ' + getNumber(target, 0))
		return prefix + name
	}

	function variableName(ctx, node) {
		if (!node.name)
			return '_next_' + serial++
		let name = node.name
		if (node.instance !== 1)
			name += '_' + node.instance
		return ctx === reset ? name + '_I' : name
	}

	function emit(ctx, node, level, stmt) {
		const body = branchBody(ctx, node, level)
		if (body)
			body.push(stmt)
		else if (level === 'constant')
			program.constant_rate.push(stmt)
		else if (level === 'sampleRate')
			program.sampling_rate.push(stmt)
		else if (level === 'control')
			emitControl(ctx.graph.controls[node.id] || [], stmt)
		else
			program.audio_rate.push(stmt)
	}

	function emitControl(controls, stmt) {
		let group = program.controls_rate.find(g => sameControls(g.controls, controls))
		if (!group) {
			const flags = controls.map(name => prefix + program.changed[name])
			const condition = flags.join(' || ') || prefix + program.firstRun
			group = { controls, condition, stmts: [] }
			program.controls_rate.push(group)
		}
		group.stmts.push(stmt)
	}

	// Initialization and processing can select different arms. If all
	// uses are guarded, evaluate the call on the first arm that needs it.
	function emitResetCall(calls) {
		const id = unique(process.name + '_extra_' + serial++)
		const value = declare(id)
		const sites = new Set()
		for (const { ctx, node } of calls) {
			const output = node.outputs[0]
			ctx.code[output] = value
			sites.add(branchBody(ctx, node, ctx.graph.rates[output]))
		}
		const assign = value + ' = ' + formatExpression(calls[0].node, [])
		if (sites.has(undefined)) {
			emitControl([], assign)
			return
		}

		const flag = declare(unique(id + '_ready'))
		emitControl([], flag + ' = 0')
		for (const body of sites)
			body.push({ condition: flag + ' == 0', arms: [[assign, flag + ' = 1']] })
	}

	function planDelay(output, input) {
		const id = unique('_delayed_' + serial++)
		const dest = declare(id)
		run.code[output] = dest

		// Snapshot reads of old state before any delay is overwritten.
		const next = run.readsDelay.has(input) ? unique(id + '_next') : null
		writers.push(() => {
			const value = expressionFor(run, input)
			if (next)
				program.audio_rate.push(constType + next + ' = ' + value)
			program.delay_updates.push(dest + ' = ' + (next || value))
		})
	}

	function isLocal(ctx, output) {
		const level = ctx.graph.rates[output]
		if (ctx === reset || level === 'constant' || ctx.cached.has(output))
			return false
		if (outputs.has(output) && level !== 'audio')
			return false
		if (level === 'control') {
			const deps = dependencies(ctx, ctx.source[output])
			return (ctx.users[output] || []).every(n => sameControls(dependencies(ctx, n), deps))
		}
		return true
	}

	function planIf(ctx, node) {
		const condition = node.inputs[0]
		for (const [level, group] of ctx.branches.get(node.id)) {
			for (const i of group.indices) {
				const variable = ifVariable(ctx.users, node.outputs[i])
				const output = variable.outputs[0]
				const local = isLocal(ctx, output)
				const name = unique(variableName(ctx, variable))
				const dest = local ? name : declare(name)
				ctx.code[output] = dest
				writers.push(() => {
					if (local && mutable)
						emit(ctx, node, level, mutable + name)
					for (const [branch, s] of arms(node, i).entries())
						group.arms[branch].push(dest + ' = ' + expressionFor(ctx, s))
				})
			}
			writers.push(() => emit(ctx, node, level, { condition: expressionFor(ctx, condition), arms: group.arms }))
		}
	}

	function statement(stmt, depth) {
		if (!stmt.arms)
			return stmt + ';'

		const pad = indent.repeat(depth)
		// Binary expressions already have their outer parentheses.
		const test = stmt.condition
		let text = 'if ' + (test.startsWith('(') ? test : '(' + test + ')')
		if (!matlab)
			text += ' {'
		for (const [i, arm] of stmt.arms.entries()) {
			if (i === 1)
				text += '\n' + pad + (matlab ? 'else' : '} else {')
			for (const child of arm)
				text += '\n' + pad + indent + statement(child, depth + 1)
		}
		return text + '\n' + pad + (matlab ? 'end' : '}')
	}

	function planNode(ctx, node) {
		if (node.op === 'IF_THEN_ELSE')
			return planIf(ctx, node)

		const { inputs, op } = node
		const output = node.outputs[0]
		if (ctx.code[output] !== undefined)
			return // Input, if result or shared reset call.

		const input = inputs[0]
		switch (op) {
			case 'NUMBER':
				ctx.code[output] = getNumber(target, node.value)
				return
			case 'SAMPLERATE':
				ctx.code[output] = prefix + 'fs'
				return
			case 'DELAY1_EXPR':
				if (ctx === reset)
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
		const publicOutput = ctx === run && outputs.has(output)
		const depth = 1 + inputs.reduce((n, s) => Math.max(n, ctx.inlineDepth[s] || 0), 0)
		const expr = () => formatExpression(node, inputs.map(s => expressionFor(ctx, s)))
		if (!publicOutput && !cache && ctx.useCount[output] === 1 && depth < maxInlineDepth) {
			ctx.inlineDepth[output] = depth
			if (inputs.some(s => ctx.readsDelay.has(s)))
				ctx.readsDelay.add(output)
			writers.push(() => ctx.code[output] = expr())
			return
		}

		const suffix = ctx === reset ? '_extraI_' : '_extra_'
		const id = unique(op === 'VAR' ? variableName(ctx, node) : process.name + suffix + serial++)
		const dest = local || level === 'constant' ? id : declare(id)
		ctx.code[output] = dest
		const left = (local ? constType : '') + dest
		writers.push(() => emit(ctx, node, level, left + ' = ' + expr()))
	}

	function formatExpression(node, args) {
		switch (node.op) {
			case 'VAR':
				return args[0]
			case 'UMINUS_EXPR':
				return '-(' + args[0] + ')'
			case 'NOT_EXPR':
				return (matlab ? '~(' : '!(') + args[0] + ')'
			case 'EXTERNAL_FUNC_CALL':
				return symbols.get(node.name) + '(' + args.join(', ') + ')'
		}
		const op = matlab && node.op === 'NOTEQUAL_EXPR' ? '~=' : binaryOperators[node.op]
		if (!op)
			throw new Error("Unexpected block operation: " + node.op)
		const expr = '(' + args[0] + ' ' + op + ' ' + args[1] + ')'
		// JavaScript && and || return one of their operands.
		if (js && (op === '&&' || op === '||'))
			return '(' + expr + ' ? 1 : 0)'
		return expr
	}
}

function renderFiles(target, program) {
	const name = program.class_name
	const files = []
	function file(filename, key) {
		const render = templates[key]
		if (!render)
			throw new Error('Missing template: ' + key + '.tmpl')
		const text = render(program).replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n')
		files.push({ name: filename, str: text.trim() + '\n' })
	}

	switch (target) {
		case 'C':
		case 'yaaaeapa':
			file(name + '.h', 'c/processor.h')
			file(name + '.c', 'c/processor.c')
			if (target === 'yaaaeapa')
				file(name + '_yaaaeapa_wrapper.c', 'yaaaeapa/wrapper.c')
			break
		case 'cpp':
		case 'VST2':
			file(name + '.h', 'cpp/processor.h')
			file(name + '.cpp', 'cpp/processor.cpp')
			if (target === 'VST2') {
				file(name + '_vst2_wrapper.h', 'vst2/wrapper.h')
				file(name + '_vst2_wrapper.cpp', 'vst2/wrapper.cpp')
			}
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
		default:
			throw new Error("Unsupported target: " + target)
	}
	return files
}

exports.generate = generate
