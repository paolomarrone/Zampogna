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

	// Ordered from the slowest update rate to the fastest.
	const Rate = Object.freeze({ constant: 0, sampleRate: 1, control: 2, audio: 3 })

	class Graph {
		constructor(id) {
			this.id = id
			this.blocks = []
			this.input_ports = []
			this.output_ports = []
			this.sources = new Map()
		}

		connect(source, dest) {
			if (!source || !dest)
				throw new Error("Missing port in connection: " + source + " -> " + dest)
			this.sources.set(dest, source)
		}

		// An initializer can change producer during normalization or CSE.
		remapOutputs(replace) {
			this.output_ports = this.output_ports.map(replace)
			this.statePorts?.forEach((p, i) => p.initial = this.output_ports[i])
		}

		// Rebuild the reverse index after pruning or rewiring the graph.
		indexTargets() {
			this.targets = new Map()
			for (const [dest, source] of this.sources) {
				if (!this.targets.has(source))
					this.targets.set(source, [])
				this.targets.get(source).push(dest)
			}
		}

		getInputSources(block) {
			return block.input_ports.map(p => this.sources.get(p)).filter(Boolean)
		}

		getInputBlocks(block) {
			return this.getInputSources(block).map(p => p.block)
		}

		getOutputBlocks(block) {
			const result = []
			for (const port of block.output_ports)
				for (const dest of this.targets.get(port) || [])
					result.push(dest.block)
			return result
		}

		ifVariable(port) {
			const targets = this.targets.get(port)
			if (targets?.length !== 1 || targets[0].block.operation !== 'VAR')
				throw new Error("Expected one variable per if output")
			return targets[0].block
		}

		toString() {
			const lines = [this.id, ...this.blocks]
			for (const [dest, source] of this.sources)
				lines.push(source + ' -> ' + dest)
			return lines.join('\n')
		}
	}

	class Block {
		constructor(nInputs, nOutputs, operation, id = '', postfix = '', val = NaN, if_owners = []) {
			this.input_ports = Array.from({ length: nInputs }, () => new Port(this))
			this.output_ports = Array.from({ length: nOutputs }, () => new Port(this))
			// An if stores the condition, all then inputs, then all else inputs.
			if (operation === 'IF_THEN_ELSE')
				for (const [i, output] of this.output_ports.entries())
					output.setArms(this.input_ports[1 + i], this.input_ports[1 + nOutputs + i])
			this.operation = operation
			this.id = id
			this.postfix = postfix
			this.val = val
			this.control_dependencies = new Set()
			this.if_owners = if_owners
		}

		label() {
			return this.id + this.postfix
		}

		getUpdateRateMax() {
			let rate = -1
			for (const input of this.input_ports)
				rate = Math.max(rate, input.update_rate)
			for (const output of this.output_ports)
				rate = Math.max(rate, output.update_rate)
			return rate
		}

		toString() {
			return this.operation + ' ' + (this.operation === 'NUMBER' ? this.val : this.label())
		}
	}

	class Port {
		constructor(block) {
			this.block = block
			this.update_rate = -1
		}

		// Keep the pairing when other outputs are added or pruned.
		setArms(left, right) {
			this.arms = [left, right]
			for (const [branch, input] of this.arms.entries()) {
				input.branch = branch
				input.result = this
			}
		}

		toString() {
			const { input_ports, output_ports } = this.block
			const index = Math.max(input_ports.indexOf(this), output_ports.indexOf(this))
			return this.block + '[' + index + ']'
		}
	}

	// Map ports as well as blocks. Port positions can change during normalization.
	function cloneBlocks(originals) {
		const blocks = new Map()
		const ports = new Map()
		for (const b of originals) {
			const copy = new Block(b.input_ports.length, b.output_ports.length, b.operation,
				b.id, b.postfix, b.val, b.if_owners)
			copy.resetCall = b.resetCall
			blocks.set(b, copy)
			for (const [i, port] of b.input_ports.entries())
				ports.set(port, copy.input_ports[i])
			for (const [i, port] of b.output_ports.entries()) {
				ports.set(port, copy.output_ports[i])
				copy.output_ports[i].initial = port.initial
			}
		}
		return { blocks, ports }
	}

	function ASTToGraph(root, initial_block, control_inputs, initial_values) {
		const graph = expand(root, initial_block)
		const inputs = new Set(graph.input_ports.map(p => p.block.id))
		for (const name of control_inputs)
			if (!inputs.has(name))
				throw new Error("Unknown control input: " + name)
		for (const name of Object.keys(initial_values))
			if (!inputs.has(name))
				throw new Error("Unknown input for initial value: " + name)

		for (const port of graph.input_ports)
			port.update_rate = control_inputs.includes(port.block.id) ? Rate.control : Rate.audio

		const init = initialGraph(graph, initial_values)
		routeDelayUpdates(graph)
		prepare(graph, false)

		init.statePorts = graph.blocks.flatMap(b => b.output_ports).filter(p => p.initial)
		init.output_ports = init.statePorts.map(p => p.initial)
		prepare(init, true)
		return [graph, init]
	}

	function prepare(graph, init) {
		removeUnreachableNodes(graph)
		if (needsNormalization(graph)) {
			normalizeIfGraphs(graph)
			removeUnreachableNodes(graph)
		}
		if (init)
			liftInitializers(graph)
		propagateUpdateRates(graph, init)
	}

	function optimize(graph, order) {
		const replacements = commonExpressions(graph, order)
		if (replacements.size) {
			for (const [source, first] of replacements)
				for (const input of graph.targets.get(source) || [])
					graph.connect(first, input)
			graph.remapOutputs(p => replacements.get(p) || p)

			// A replacement always precedes its copies. Only dead blocks
			// need to be removed from the schedule.
			const live = removeUnreachableNodes(graph)
			order = order.filter(b => live.has(b))
		}
		markCachedOutputs(graph)
		propagateControlDependencies(graph)
		return order
	}

	function expand(root, entry) {
		const graph = new Graph(entry)
		const stack = new Set()
		let expansions = 1

		function add(block) {
			graph.blocks.push(block)
			return block
		}

		function scope(parent, body, args, suffix, owners) {
			const vars = Object.create(parent?.vars || null)
			const defs = Object.create(parent?.defs || null)
			const env = { vars, defs }
			if (!parent)
				vars.fs = add(new Block(0, 1, 'SAMPLERATE', 'fs', suffix))

			function variable(id) {
				vars[id] = add(new Block(1, 1, 'VAR', id, suffix, NaN, owners))
			}

			for (const arg of args)
				variable(arg.val)
			// Bind all declarations first, including forward references.
			for (const stmt of body) {
				if (stmt.name === 'BLOCK_DEF')
					defs[stmt.id.val] = { block: stmt, env }
				else
					for (const output of stmt.outputs)
						if (!output.init && output.val !== '_')
							variable(output.val)
			}

			for (const stmt of body) {
				if (stmt.name === 'BLOCK_DEF')
					continue
				let outputs
				if (stmt.name === 'ASSIGNMENT')
					outputs = expression(stmt.expr, env, owners)
				else if (stmt.name === 'IF_THEN_ELSE')
					outputs = conditional(stmt, env, owners)
				else
					outputs = instantiate(stmt, env, owners).outputs

				for (const [i, output] of stmt.outputs.entries()) {
					if (output.val === '_')
						continue
					const v = vars[output.val]
					if (output.init)
						v.initializer = outputs[i]
					else
						graph.connect(outputs[i], v.input_ports[0])
				}
			}
			return env
		}

		function instantiate(block, parent, owners, suffix = '_' + ++expansions) {
			if (stack.has(block))
				throw new Error("Recursive block expansion: " + block.id.val)
			stack.add(block)
			const { vars } = scope(parent, block.body, block.inputs, suffix, owners)
			stack.delete(block)
			return {
				inputs: block.inputs.map(arg => vars[arg.val].input_ports[0]),
				outputs: block.outputs.map(arg => vars[arg.val].output_ports[0])
			}
		}

		function expression(expr, env, owners) {
			if (expr.name === 'ID' || expr.name === 'SAMPLERATE')
				return env.vars[expr.val].output_ports
			if (expr.name === 'NUMBER')
				return add(new Block(0, 1, 'NUMBER', '', '', expr.val, owners)).output_ports

			let inputs, outputs
			if (expr.kind === 'BLOCK_CALL') {
				// The body sees its definition scope. Arguments belong to the caller.
				const def = env.defs[expr.id.val]
				const instance = instantiate(def.block, def.env, owners)
				inputs = instance.inputs
				outputs = instance.outputs
			}
			else {
				const op = expr.kind === 'FUNC_CALL' ? 'EXTERNAL_FUNC_CALL' : expr.kind || expr.name
				const id = op === 'EXTERNAL_FUNC_CALL' ? expr.id.val : ''
				const block = add(new Block(expr.args.length, 1, op, id, '', NaN, owners))
				// Clones share a call, but two invocations of the same block do not.
				if (op === 'EXTERNAL_FUNC_CALL' && !expr.args.length)
					block.resetCall = Symbol()
				inputs = block.input_ports
				outputs = block.output_ports
			}
			for (const [i, input] of inputs.entries())
				graph.connect(expression(expr.args[i], env, owners)[0], input)
			return outputs
		}

		function conditional(stmt, env, owners) {
			const n = stmt.outputs.length
			const node = new Block(1 + 2 * n, n, 'IF_THEN_ELSE', '', '', NaN, owners)
			const inputs = expression(stmt.condition, env, owners)
			const left = instantiate(stmt.if, env, [...owners, { ifblock: node, branch: 0 }])
			const right = instantiate(stmt.else, env, [...owners, { ifblock: node, branch: 1 }])
			const sources = inputs.concat(left.outputs, right.outputs)
			for (const [i, source] of sources.entries())
				graph.connect(source, node.input_ports[i])
			return add(node).output_ports
		}

		const globals = scope(null, root.stmts, [], '_0', [])
		const def = globals.defs[entry]
		if (!def)
			throw new Error("Undefined initial block: " + entry + ". Available blocks: " + Object.keys(globals.defs))
		const main = instantiate(def.block, def.env, [], '')
		graph.input_ports = main.inputs
		graph.output_ports = main.outputs
		return graph
	}

	function initialGraph(graph, values) {
		const init = new Graph(graph.id)
		const { blocks, ports } = cloneBlocks(graph.blocks)
		for (const [block, copy] of blocks) {
			if (copy.operation === 'VAR')
				copy.postfix += '_I'
			copy.if_owners = block.if_owners.map(o => ({ ifblock: blocks.get(o.ifblock), branch: o.branch }))
			init.blocks.push(copy)
		}

		// An @ assignment replaces the variable's definition only during initialization.
		for (const [dest, source] of graph.sources) {
			const initial = ports.get(dest.block.initializer || source)
			init.connect(initial, ports.get(dest))
			if (dest.block.operation === 'DELAY1_EXPR')
				dest.block.output_ports[0].initial = initial
		}

		for (const port of graph.input_ports) {
			const input = blocks.get(port.block)
			input.input_ports = []
			input.operation = 'NUMBER'
			const value = Object.hasOwn(values, input.id) ? values[input.id] : 0
			input.val = Number(value)
			if (!Number.isFinite(input.val) || String(value).trim() === '')
				throw new Error("Invalid initial value for " + input.id + ": " + value)
			if (port.update_rate === Rate.control)
				port.block.output_ports[0].initial = input.output_ports[0]
		}
		return init
	}

	// Reset runs even for inactive branches. Keep conditionals inside the
	// initializer, but remove the guards surrounding its declaration.
	function liftInitializers(init) {
		for (const { block } of init.output_ports) {
			if (!block.if_owners.length)
				continue
			const outer = new Set(block.if_owners.map(o => o.ifblock))
			const pending = new Set([block])
			for (const b of pending) {
				const owners = b.if_owners.filter(o => !outer.has(o.ifblock))
				if (owners.length === b.if_owners.length)
					continue
				b.if_owners = owners
				for (const input of init.getInputBlocks(b))
					pending.add(input)
			}
		}
	}

	function addIfOutput(graph, node, left, right, id = '', postfix = '') {
		const variable = new Block(1, 1, 'VAR', id, postfix, NaN, node.if_owners)
		graph.blocks.push(variable)
		const a = new Port(node)
		const b = new Port(node)
		const output = new Port(node)
		output.setArms(a, b)
		node.input_ports.splice(1 + node.output_ports.length, 0, a)
		node.input_ports.push(b)
		node.output_ports.push(output)
		graph.connect(left, a)
		graph.connect(right, b)
		graph.connect(output, variable.input_ports[0])
		return variable.output_ports[0]
	}

	// Each enclosing if selects the next state or keeps the old one.
	// Normalization can then copy expressions without copying memory.
	function routeDelayUpdates(graph) {
		for (const [input, source] of graph.sources) {
			const delay = input.block
			if (delay.operation !== 'DELAY1_EXPR' || !delay.if_owners.length)
				continue
			const state = delay.output_ports[0]
			let next = source
			for (let i = delay.if_owners.length - 1; i >= 0; i--) {
				const { ifblock, branch } = delay.if_owners[i]
				next = addIfOutput(graph, ifblock, branch ? state : next, branch ? next : state)
			}
			delay.if_owners = []
			graph.connect(next, input)
		}
	}

	function removeUnreachableNodes(graph) {
		const live = new Set()
		const blocks = new Set()
		const ordered = []
		const pending = [...graph.output_ports].reverse()
		function follow(input) {
			live.add(input)
			if (graph.sources.has(input))
				pending.push(graph.sources.get(input))
		}

		while (pending.length) {
			const port = pending.pop()
			if (port instanceof Block) {
				ordered.push(port)
				continue
			}
			if (live.has(port))
				continue
			live.add(port)
			const block = port.block
			const first = !blocks.has(block)
			if (first) {
				blocks.add(block)
				pending.push(block)
			}
			if (port.arms) {
				follow(port.arms[1])
				follow(port.arms[0])
				if (first)
					follow(block.input_ports[0])
			}
			else if (first) {
				for (let i = block.input_ports.length - 1; i >= 0; i--)
					follow(block.input_ports[i])
			}
		}

		for (const block of blocks) {
			if (block.operation === 'IF_THEN_ELSE') {
				block.input_ports = block.input_ports.filter(p => live.has(p))
				block.output_ports = block.output_ports.filter(p => live.has(p))
			}
		}
		graph.blocks = ordered
		graph.input_ports = graph.input_ports.filter(p => blocks.has(p.block))
		for (const input of graph.sources.keys())
			if (!live.has(input))
				graph.sources.delete(input)
		graph.indexTargets()
		return blocks
	}

	function outputRate(output, init) {
		const block = output.block
		switch (block.operation) {
			case 'NUMBER':
				return Rate.constant
			case 'SAMPLERATE':
				return Rate.sampleRate
			case 'EXTERNAL_FUNC_CALL':
				// C static initializers cannot call functions.
				return block.resetCall ? Rate.control : Math.max(Rate.sampleRate, block.getUpdateRateMax())
			case 'DELAY1_EXPR':
				return init ? block.getUpdateRateMax() : Rate.audio
			case 'IF_THEN_ELSE':
				// setSampleRate is the first scope that can contain an if statement.
				const [left, right] = output.arms
				return Math.max(Rate.sampleRate, block.input_ports[0].update_rate, left.update_rate, right.update_rate)
			default:
				return block.getUpdateRateMax()
		}
	}

	function propagateUpdateRates(graph, init) {
		// Rates only increase. Each change wakes the connected consumers.
		const pending = new Set(graph.blocks)
		for (const block of pending) {
			pending.delete(block)
			for (const output of block.output_ports) {
				const rate = outputRate(output, init)
				if (rate <= output.update_rate)
					continue
				output.update_rate = rate
				for (const dest of graph.targets.get(output) || []) {
					dest.update_rate = rate
					pending.add(dest.block)
				}
			}
		}
	}

	// Reachability already visits dependencies before their users in a
	// feed-forward graph. Only a back edge can require normalization.
	function needsNormalization(graph) {
		if (!graph.blocks.some(b => b.operation === 'IF_THEN_ELSE'))
			return false
		const seen = new Set()
		for (const b of graph.blocks) {
			if (b.operation !== 'DELAY1_EXPR')
				for (const input of graph.getInputBlocks(b))
					if (input.operation !== 'DELAY1_EXPR' && !seen.has(input))
						return true
			seen.add(b)
		}
		return false
	}

	function normalizeIfGraphs(graph) {
		const seen = new Set()
		const pending = graph.output_ports.map(p => p.block).reverse()
		while (pending.length) {
			const block = pending.pop()
			if (seen.has(block))
				continue
			seen.add(block)
			if (block.operation === 'IF_THEN_ELSE')
				normalizeIf(graph, block)
			const inputs = graph.getInputBlocks(block)
			for (let i = inputs.length - 1; i >= 0; i--)
				pending.push(inputs[i])
		}
	}

	// Follow paths from an if output back to an input of the same if.
	// A delay breaks the dependency for the current sample.
	function feedbackBlocks(graph, node, outputs) {
		const inputs = graph.getInputBlocks(node)
		const upstream = new Set(inputs.slice(1))
		for (const b of upstream) {
			if (b === node || b.operation === 'DELAY1_EXPR')
				continue
			for (const input of graph.getInputBlocks(b))
				upstream.add(input)
		}

		const moved = new Set()
		if (!upstream.has(node))
			return moved
		const paths = new Set(outputs.keys())
		for (const b of paths) {
			for (const dest of graph.getOutputBlocks(b))
				if (dest !== node && dest.operation !== 'DELAY1_EXPR' && upstream.has(dest))
					paths.add(dest)
			if (outputs.has(b) || b.if_owners.some(o => o.ifblock === node))
				continue
			moved.add(b)
			if (b.operation === 'IF_THEN_ELSE')
				for (const dest of graph.getOutputBlocks(b))
					moved.add(dest)
		}
		// A nested if moves together with its branches.
		if (moved.size)
			for (const b of graph.blocks)
				if (b.if_owners.some(o => moved.has(o.ifblock)))
					moved.add(b)
		return moved
	}

	// Move each computation on a feedback path into the then arm and
	// put its copy in the else arm. Merge only values needed outside.
	function normalizeIf(graph, node) {
		const outputs = new Map(node.output_ports.map(port => [graph.ifVariable(port), port]))
		const moved = feedbackBlocks(graph, node, outputs)
		if (!moved.size)
			return

		const { blocks, ports } = cloneBlocks(moved)
		const merged = new Map()
		function merge(port) {
			if (!merged.has(port)) {
				const { id, postfix } = port.block
				merged.set(port, addIfOutput(graph, node, port, ports.get(port), id, postfix))
			}
			return merged.get(port)
		}

		const sources = graph.sources
		graph.sources = new Map()
		for (const [dest, source] of sources) {
			if (ports.has(dest)) {
				const output = outputs.get(source.block)
				if (output) {
					const [left, right] = output.arms
					graph.connect(sources.get(left), dest)
					graph.connect(sources.get(right), ports.get(dest))
				}
				else {
					graph.connect(source, dest)
					graph.connect(ports.get(source) || source, ports.get(dest))
				}
				continue
			}
			if (!ports.has(source)) {
				graph.connect(source, dest)
				continue
			}
			// A next-state value may feed an arm of the if directly.
			const to = dest.block
			const branch = to === node ? dest.branch : to.if_owners.find(o => o.ifblock === node)?.branch
			if (branch === undefined)
				graph.connect(merge(source), dest)
			else
				graph.connect(branch ? ports.get(source) : source, dest)
		}
		graph.remapOutputs(p => ports.has(p) ? merge(p) : p)
		graph.indexTargets()

		for (const [b, copy] of blocks) {
			const nested = b.if_owners.filter(o => moved.has(o.ifblock))
			b.if_owners = [...node.if_owners, { ifblock: node, branch: 0 }, ...nested]
			copy.if_owners = [...node.if_owners, { ifblock: node, branch: 1 },
				...nested.map(o => ({ ifblock: blocks.get(o.ifblock), branch: o.branch }))]
			b.postfix += '_b0'
			copy.postfix += '_c__b1'
			graph.blocks.push(copy)
		}
	}

	// Number values in dependency order. Each delay and reset call keeps
	// its own identity, even when two instances have identical inputs.
	function commonExpressions(graph, order) {
		const numbers = new Map()
		const expressions = new Map()
		const replacements = new Map()
		const outputs = new Set(graph.output_ports)

		function number(item) {
			if (!numbers.has(item))
				numbers.set(item, numbers.size)
			return numbers.get(item)
		}

		for (const block of order) {
			const op = block.operation
			if (op === 'DELAY1_EXPR' || op === 'IF_THEN_ELSE' || block.resetCall)
				continue

			const output = block.output_ports[0]
			const args = graph.getInputSources(block).map(number)
			let value = ''
			if (op === 'VAR') {
				if (!args.length)
					continue // Entry input.
				// Look through aliases, but keep the names of public outputs.
				numbers.set(output, args[0])
				if (outputs.has(output))
					continue
			}
			else if (op === 'NUMBER')
				value = block.val
			else if (op === 'EXTERNAL_FUNC_CALL')
				value = block.id

			// Each nested if belongs to exactly one enclosing arm.
			const owner = block.if_owners.at(-1)
			const scope = owner ? number(owner.ifblock) + '.' + owner.branch : ''
			const key = [scope, output.update_rate, op, value, ...args].join(':')
			const first = expressions.get(key)
			if (!first) {
				expressions.set(key, output)
				continue
			}
			numbers.set(output, number(first))
			replacements.set(output, first)
		}

		return replacements
	}

	function markCachedOutputs(graph) {
		for (const [input, source] of graph.sources) {
			// The condition feeds every output. Each branch input feeds just one.
			const rate = input.result ? input.result.update_rate : input.block.getUpdateRateMax()
			if (source.update_rate < rate)
				source.toBeCached = true
		}
	}

	function propagateControlDependencies(graph) {
		for (const port of graph.input_ports) {
			if (port.update_rate !== Rate.control)
				continue
			const name = port.block.label()
			const reachable = new Set([port.block])
			for (const block of reachable) {
				block.control_dependencies.add(name)
				for (const dest of graph.getOutputBlocks(block))
					reachable.add(dest)
			}
		}
	}

	exports.Rate = Rate
	exports.ASTToGraph = ASTToGraph
	exports.optimize = optimize

}());
