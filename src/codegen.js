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

	const { Rate } = require('./graph')
	const bindings = require('./bindings')
	const { identifiers } = require('./identifiers')
	const templates = require('./templates')

	function getNumber(target, n) {
		if (!Number.isFinite(n))
			throw new Error("Invalid number: " + n)
		const value = String(n)
		if (target === 'MATLAB' || target === 'js')
			return value
		return value + (/[.e]/.test(value) ? 'f' : '.0f')
	}

	const binaryOperators = {
		PLUS_EXPR: '+', MINUS_EXPR: '-', TIMES_EXPR: '*', DIV_EXPR: '/',
		OR_EXPR: '||', AND_EXPR: '&&', EQUAL_EXPR: '==', NOTEQUAL_EXPR: '!=',
		LESS_EXPR: '<', LESSEQUAL_EXPR: '<=', GREATER_EXPR: '>', GREATEREQUAL_EXPR: '>='
	}

	// Bound nesting in the generated source for C compilers and JS engines.
	const maxInlineDepth = 64

	function generate(target, graph, initGraph, schedule, initSchedule, options) {
		const matlab = target === 'MATLAB'
		const js = target === 'js'
		const constType = matlab ? '' : js ? 'const ' : 'const float '
		const mutable = matlab ? '' : js ? 'let ' : 'float '
		const indent = matlab ? '  ' : target === 'd' ? '    ' : '\t'
		const prefix = js ? 'this.' : ['C', 'yaaaeapa'].includes(target) ? 'instance->' : ''
		const code = new Map()
		const inlineDepth = new Map()
		const readsDelay = new Set()
		const branches = new Map()
		const outputs = new Set(graph.output_ports)
		const initUses = new Map()
		for (const port of initGraph.output_ports)
			initUses.set(port, (initUses.get(port) || 0) + 1)
		const controls = graph.input_ports.filter(p => p.update_rate === Rate.control).map(p => p.block.label())
		const blocks = schedule.concat(initSchedule)
		const { symbols, headers, math } = bindings.resolve(target, blocks, options)
		const { unique, control } = identifiers(target, graph.id, controls, symbols)

		const audio = new Map()
		for (const port of graph.input_ports)
			if (port.update_rate === Rate.audio)
				audio.set(port.block, unique(port.block.label()))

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
			class_name: graph.id,
			control_inputs: controls,
			audio_inputs: [...audio.values()],
			outputs: graph.output_ports.map(p => unique(p.block.label() + '_out_')),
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

		const resetCalls = new Map()
		for (const block of blocks) {
			if (block.operation === 'DELAY1_EXPR')
				readsDelay.add(block.output_ports[0])
			if (block.resetCall) {
				if (!resetCalls.has(block.resetCall))
					resetCalls.set(block.resetCall, [])
				resetCalls.get(block.resetCall).push(block)
			}
			if (block.operation === 'IF_THEN_ELSE') {
				const levels = new Map()
				for (const port of block.output_ports) {
					const rate = port.update_rate
					if (!levels.has(rate))
						levels.set(rate, { arms: [[], []], outputs: [] })
					levels.get(rate).outputs.push(port)
				}
				branches.set(block, levels)
			}
		}

		for (const port of graph.input_ports) {
			const block = port.block
			const input = port.update_rate === Rate.audio ? audio.get(block) + index : prefix + control[block.label()]
			code.set(block.output_ports[0], input)
		}
		for (const calls of resetCalls.values())
			if (calls.length > 1 || controlDependencies(calls[0]).size)
				emitResetCall(calls)

		// In a feedback loop a delay can be read before its update is scheduled.
		// Bind all state and variable names before rendering expressions.
		const writers = []
		const delays = []
		for (const block of schedule)
			planBlock(graph, block)
		for (const block of initSchedule)
			planBlock(initGraph, block)
		for (const write of writers)
			write()

		for (const output of delays)
			program.reset.push(expressionFor(output) + ' = ' + expressionFor(output.initial))
		for (const [i, port] of graph.output_ports.entries())
			program.output_updates.push(program.outputs[i] + index + ' = ' + expressionFor(port))
		for (const input of graph.input_ports) {
			if (input.update_rate !== Rate.control)
				continue
			const output = input.block.output_ports[0]
			const value = expressionFor(output.initial)
			program.defaults[input.block.label()] = value
			program.init.push(expressionFor(output) + ' = ' + value)
		}

		program.controls_rate.sort((a, b) => a.set.size - b.set.size)
		return renderFiles(target, program)

		function expressionFor(port) {
			if (!code.has(port))
				throw new Error("Missing expression for " + port)
			return code.get(port)
		}

		function declare(name) {
			program.state.push(name)
			program.init.push(prefix + name + ' = ' + getNumber(target, 0))
			return prefix + name
		}

		// A slower expression can be shared outside a faster branch.
		function branchBody(block, level) {
			for (let i = block.if_owners.length - 1; i >= 0; i--) {
				const { ifblock, branch } = block.if_owners[i]
				const group = branches.get(ifblock)?.get(level)
				if (group)
					return group.arms[branch]
			}
		}

		function emit(block, level, stmt) {
			const body = branchBody(block, level)
			if (body)
				body.push(stmt)
			else if (level === Rate.constant)
				program.constant_rate.push(stmt)
			else if (level === Rate.sampleRate)
				program.sampling_rate.push(stmt)
			else if (level === Rate.control)
				emitControl(block.control_dependencies, stmt)
			else
				program.audio_rate.push(stmt)
		}

		function emitControl(set, stmt) {
			let group = program.controls_rate.find(g => sameSet(g.set, set))
			if (!group) {
				const flags = Array.from(set, name => prefix + program.changed[name])
				const condition = flags.join(' || ') || prefix + program.firstRun
				group = { set, condition, stmts: [] }
				program.controls_rate.push(group)
			}
			group.stmts.push(stmt)
		}

		// Initialization and processing can select different arms. If all
		// uses are guarded, evaluate the call on the first arm that needs it.
		function emitResetCall(calls) {
			const id = unique(graph.id + '_extra_' + serial++)
			const value = declare(id)
			const sites = new Set()
			for (const block of calls) {
				code.set(block.output_ports[0], value)
				sites.add(branchBody(block, Rate.control))
			}
			const assign = value + ' = ' + formatExpression(calls[0], [])
			if (sites.has(undefined)) {
				emitControl(new Set(), assign)
				return
			}

			const flag = declare(unique(id + '_ready'))
			emitControl(new Set(), flag + ' = 0')
			for (const body of sites)
				body.push({ condition: flag + ' == 0', arms: [[assign, flag + ' = 1']] })
		}

		function planDelay(output, input) {
			const id = unique('_delayed_' + serial++)
			const state = declare(id)
			code.set(output, state)
			delays.push(output)

			// Snapshot reads of old state before any delay is overwritten.
			const next = readsDelay.has(input) ? unique(id + '_next') : null
			writers.push(() => {
				const value = expressionFor(input)
				if (next)
					program.audio_rate.push(constType + next + ' = ' + value)
				program.delay_updates.push(state + ' = ' + (next || value))
			})
		}

		function controlDependencies(block) {
			// A control-rate branch executes with the outermost enclosing if.
			for (const { ifblock } of block.if_owners)
				if (branches.get(ifblock)?.has(Rate.control))
					return ifblock.control_dependencies
			return block.control_dependencies
		}

		function isLocal(g, output, consumers) {
			const { block, update_rate } = output
			if (g === initGraph || update_rate < Rate.sampleRate || output.toBeCached)
				return false
			if (outputs.has(output) && update_rate !== Rate.audio)
				return false
			if (update_rate === Rate.control) {
				const deps = controlDependencies(block)
				return consumers.every(b => sameSet(controlDependencies(b), deps))
			}
			return true
		}

		function planIf(g, block) {
			const condition = g.sources.get(block.input_ports[0])
			for (const [level, group] of branches.get(block)) {
				const { arms } = group
				for (const port of group.outputs) {
					const variable = g.ifVariable(port)
					const output = variable.output_ports[0]
					const local = isLocal(g, output, g.getOutputBlocks(variable))
					const name = unique(variable.id ? variable.label() : '_next_' + serial++)
					const dest = local ? name : declare(name)
					code.set(output, dest)
					writers.push(() => {
						if (local && mutable)
							emit(block, level, mutable + name)
						for (const input of port.arms)
							arms[input.branch].push(dest + ' = ' + expressionFor(g.sources.get(input)))
					})
				}
				writers.push(() => emit(block, level, { condition: expressionFor(condition), arms }))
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

		function planBlock(g, block) {
			if (block.operation === 'IF_THEN_ELSE')
				return planIf(g, block)

			const output = block.output_ports[0]
			if (code.has(output))
				return // Input, if result or shared reset call.

			const inputs = g.getInputSources(block)
			const init = g === initGraph
			switch (block.operation) {
				case 'NUMBER':
					code.set(output, getNumber(target, block.val))
					return
				case 'SAMPLERATE':
					code.set(output, prefix + 'fs')
					return
				case 'DELAY1_EXPR':
					if (init)
						writers.push(() => code.set(output, expressionFor(inputs[0])))
					else
						planDelay(output, inputs[0])
					return
				case 'VAR': {
					const input = inputs[0]
					// A shared coefficient already has storage across rate changes.
					if (input.toBeCached || input.block.operation === 'NUMBER') {
						writers.push(() => code.set(output, expressionFor(input)))
						return
					}
					break
				}
			}

			const level = output.update_rate
			const named = block.operation === 'VAR'
			const consumers = g.getOutputBlocks(block)
			const local = isLocal(g, output, consumers)
			const cache = output.toBeCached || (level === Rate.control && !local)
			const shared = consumers.length + (initUses.get(output) || 0) > 1
			const depth = 1 + inputs.reduce((n, p) => Math.max(n, inlineDepth.get(p) || 0), 0)
			if (!outputs.has(output) && !cache && !shared && depth < maxInlineDepth) {
				inlineDepth.set(output, depth)
				if (inputs.some(p => readsDelay.has(p)))
					readsDelay.add(output)
				writers.push(() => code.set(output, formatExpression(block, inputs)))
				return
			}

			const id = unique(named ? block.label() : graph.id + (init ? '_extraI_' : '_extra_') + serial++)
			const dest = local || level === Rate.constant ? id : declare(id)
			code.set(output, dest)
			const left = (local ? constType : '') + dest
			writers.push(() => emit(block, level, left + ' = ' + formatExpression(block, inputs)))
		}

		function formatExpression(block, inputs) {
			const args = inputs.map(expressionFor)
			switch (block.operation) {
				case 'VAR':
					return args[0]
				case 'UMINUS_EXPR':
					return '-(' + args[0] + ')'
				case 'NOT_EXPR':
					return (matlab ? '~(' : '!(') + args[0] + ')'
				case 'EXTERNAL_FUNC_CALL':
					return symbols.get(block.id) + '(' + args.join(', ') + ')'
			}
			const op = matlab && block.operation === 'NOTEQUAL_EXPR' ? '~=' : binaryOperators[block.operation]
			if (!op)
				throw new Error("Unexpected block operation: " + block.operation)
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

	function sameSet(a, b) {
		if (a.size !== b.size)
			return false
		for (const value of a)
			if (!b.has(value))
				return false
		return true
	}

	exports.generate = generate
}())
