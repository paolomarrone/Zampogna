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

const { canTrap, err } = require('./semantics')

// Keep file and line for diagnostics after expansion, independently of
// the optional source map with full character ranges.
function location({ file, line }) {
	return { file, line }
}

// Each output defines a signal. Inputs, captures and initializers refer to
// signals by ID, even when their producer has several outputs.
function build(tree, files) {
	const definitions = []
	const sourceMap = files && { files: Object.fromEntries(files), definitions: {}, nodes: {} }
	let nextNode = 0
	let nextSignal = 0

	function define(name, parent) {
		const def = { id: definitions.length, name, parent, inputs: [], outputs: [], nodes: [] }
		definitions.push(def)
		return def
	}

	function record(node, expr) {
		if (sourceMap)
			(sourceMap.nodes[node.id] ??= []).push(expr.loc)
	}

	function buildBody(def, block, outer) {
		const scope = Object.create(outer)

		function add(op, fields, types) {
			const outputs = types.map(() => nextSignal++)
			const node = { id: nextNode++, op, inputs: [], outputs, types, ...fields }
			def.nodes.push(node)
			return node
		}

		function variable(arg) {
			const node = add('VAR', { name: arg.val, loc: location(arg.loc) }, [arg.type])
			scope[arg.val] = node
			record(node, arg)
			return node.outputs[0]
		}

		if (!outer)
			scope.fs = add('SAMPLERATE', { name: 'fs' }, ['float'])
		def.inputs = block.inputs.map(variable)

		// Declare the whole scope before resolving forward references.
		for (const stmt of block.body) {
			if (stmt.name === 'BLOCK_DEF')
				scope[stmt.key] = define(stmt.id.val, def.id)
			else
				for (const output of stmt.outputs)
					if (!output.init && output.val !== '_')
						variable(output)
		}
		def.outputs = block.outputs.map(arg => scope[arg.val].outputs[0])
		if (def.name)
			def.loc = location(block.id.loc)
		if (sourceMap && def.name) {
			sourceMap.definitions[def.id] = block.id.loc
			for (const arg of block.outputs)
				record(scope[arg.val], arg)
		}

		function nested(block) {
			const child = define('', def.id)
			buildBody(child, block, scope)
			return child.id
		}

		function input(expr) {
			const node = expression(expr)
			record(node, expr)
			return node.outputs[0]
		}

		function expression(expr) {
			if (expr.name === 'ID' || expr.name === 'SAMPLERATE')
				return scope[expr.val]
			if (expr.name === 'UPLUS_EXPR')
				return expression(expr.args[0])
			if (expr.name === 'NUMBER')
				return add('NUMBER', { value: expr.val }, expr.types)

			// Number calls from the outside in, as in the source.
			if (expr.name === 'BLOCK_CALL') {
				const definition = scope[expr.key].id
				const call = add('BLOCK_CALL', { definition, loc: location(expr.loc) }, expr.types)
				call.inputs = expr.args.map(input)
				return call
			}
			const inputs = expr.args.map(input)
			if (expr.name === 'EXTERNAL_FUNC_CALL')
				return add('EXTERNAL_FUNC_CALL', { name: expr.id.val, inputs }, expr.types)
			const node = add(expr.name, { inputs }, expr.types)
			if (canTrap(expr.name, expr.types[0]))
				node.loc = location(expr.loc)
			return node
		}

		for (const stmt of block.body) {
			if (stmt.name === 'BLOCK_DEF') {
				buildBody(scope[stmt.key], stmt, scope)
				continue
			}

			const types = stmt.outputs.map(p => p.type)
			let source
			if (stmt.name === 'ASSIGNMENT')
				source = expression(stmt.expr)
			else if (stmt.name === 'IF_THEN_ELSE')
				source = add('IF_THEN_ELSE', {
					inputs: [input(stmt.condition)],
					branches: [nested(stmt.if), nested(stmt.else)]
				}, types)
			else
				source = add('BLOCK_CALL', { definition: nested(stmt) }, types)
			record(source, stmt.expr || stmt)

			for (const [i, output] of stmt.outputs.entries()) {
				if (output.val === '_')
					continue
				const node = scope[output.val]
				if (output.init) {
					record(node, output)
					node.initial = source.outputs[i]
					node.initialLoc = location(output.loc)
				} else
					node.inputs.push(source.outputs[i])
			}
		}
	}

	const globals = define('', null)
	buildBody(globals, { inputs: [], outputs: [], body: tree.stmts }, null)
	return sourceMap ? { definitions, sourceMap } : { definitions }
}

function flatten({ definitions }, entry) {
	const entries = definitions.filter(d => d.parent === 0)
	const [main, other] = entries.filter(d => d.name === entry)
	if (other)
		err('ambiguous initial block: ' + entry, other.loc)
	if (!main)
		throw new Error('Undefined initial block: ' + entry + '. Available blocks: ' + entries.map(d => d.name))

	const nodes = []
	const producer = []
	const active = new Set()
	// Instance 0 holds globals, 1 is the entry, and each call gets a fresh ID.
	const instances = [{ definition: 0 }, { definition: main.id }]

	function instantiate(instance, signals, guards) {
		const def = definitions[instances[instance].definition]
		active.add(def.id)

		function call(node, definition, childGuards = guards) {
			if (active.has(definition))
				err('recursive block expansion: ' + definitions[definition].name, node.loc)
			const id = instances.length
			instances.push({ definition, parent: instance, call: node.id })
			return instantiate(id, Object.create(signals), childGuards)
		}

		function expand(node) {
			if (node.op === 'BLOCK_CALL')
				return call(node, node.definition)

			const copy = {
				id: nodes.length, op: node.op, instance, origin: node.id,
				inputs: [], outputs: [], types: node.types
			}
			nodes.push(copy)
			for (let i = 0; i < node.outputs.length; i++) {
				copy.outputs.push(producer.length)
				producer.push(copy)
			}
			if (node.name !== undefined)
				copy.name = node.name
			if (node.loc)
				copy.loc = node.loc
			if (node.initialLoc)
				copy.initialLoc = node.initialLoc
			if (node.value !== undefined)
				copy.value = node.value
			if (guards.length)
				copy.guards = guards
			if (node.branches) {
				for (const [i, branch] of node.branches.entries()) {
					const arm = call(node, branch, [...guards, [copy.id, i]])
					copy.inputs.push(...arm.outputs)
				}
			}
			return copy
		}

		// Expand every call before resolving forward references.
		const expanded = def.nodes.map(node => {
			const copy = expand(node)
			for (const [i, output] of node.outputs.entries())
				signals[output] = copy.outputs[i]
			return { node, copy }
		})

		const resolve = id => signals[id]
		for (const { node, copy } of expanded) {
			const inputs = node.inputs.map(resolve)
			if (node.op === 'BLOCK_CALL') {
				for (const [i, input] of copy.inputs.entries())
					producer[input].inputs = [inputs[i]]
				continue
			}
			// For an if, the condition precedes the two expanded arms.
			copy.inputs.unshift(...inputs)
			if (node.initial !== undefined)
				copy.initial = resolve(node.initial)
		}
		active.delete(def.id)
		return {
			inputs: def.inputs.map(resolve),
			outputs: def.outputs.map(resolve)
		}
	}

	const globals = Object.create(null)
	instantiate(0, globals, [])
	const { inputs, outputs } = instantiate(1, Object.create(globals), [])
	// All forward references are resolved. Guards read the condition signal,
	// independently of how many outputs of the if survive.
	for (const node of nodes)
		if (node.guards)
			node.guards = node.guards.map(([id, side]) => [nodes[id].inputs[0], side])
	return { name: entry, loc: main.loc, inputs, outputs, nodes, instances }
}

module.exports = { build, flatten }
