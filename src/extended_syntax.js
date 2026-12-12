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

	const { arity } = require('./functions')

	class Scope {
		constructor(id, parent) {
			this.id = id
			this.elements = Object.create(parent?.elements || null)
		}

		local(id) {
			if (Object.hasOwn(this.elements, id))
				return this.elements[id]
		}

		add(id, item) {
			if (id === '_')
				return
			if (this.local(id))
				err("ID assigned twice: " + id)
			this.elements[id] = item
		}

		toString() {
			let text = this.id + ": [\n"
			for (const [id, item] of Object.entries(this.elements)) {
				text += '\t' + id + ": [\n"
				for (const [key, value] of Object.entries(item))
					text += '\t\t' + key + ':\t' + value + '\n'
				text += '\t]\n'
			}
			return text + ']\n'
		}
	}

	function validate(root, bindings = {}) {
		const reserved = new Scope('_reserved_')
		reserved.add('delay1', { kind: 'builtin', inputsN: 1, outputsN: 1 })
		const program = new Scope('_program_', reserved)
		const scopes = [reserved, program]

		checkBody(program, root.stmts)
		return scopes

		function checkBlock(parent, block) {
			const scope = new Scope(block.id.val, parent)
			scopes.push(scope)
			for (const input of block.inputs)
				scope.add(input.val, { kind: 'port_in', used: false })
			for (const output of block.outputs)
				scope.add(output.val, { kind: 'port_out', used: true })
			checkBody(scope, block.body)
		}

		function checkBody(scope, body) {
			// Bind the entire scope before resolving forward references and @ values.
			for (const stmt of body)
				declare(scope, stmt)

			for (const stmt of body) {
				switch (stmt.name) {
					case 'ASSIGNMENT':
						for (const output of stmt.outputs)
							if (output.init)
								checkInitializer(scope, output.val)
						checkExpression(scope, stmt.expr, bindings, stmt.outputs.length)
						break
					case 'IF_THEN_ELSE':
						checkExpression(scope, stmt.condition, bindings)
						checkBlock(scope, stmt.if)
						checkBlock(scope, stmt.else)
						break
					case 'BLOCK_DEF':
					case 'ANONYM_BLOCK_DEF':
						checkBlock(scope, stmt)
						break
				}
			}

			for (const [id, item] of Object.entries(scope.elements)) {
				if (item.kind === 'port_out' && !item.assigned)
					err("Output port not assigned: " + id)
				if (item.used === false)
					warn(item.kind + " " + id + " not used")
			}
		}

		function declare(scope, stmt) {
			const topLevel = scope === program
			if (stmt.name !== 'ASSIGNMENT') {
				if (stmt.outputs.some(o => o.init))
					err("Cannot use '@' in block definitions")
				if (stmt.outputs.some(o => o.val === '_'))
					err("Cannot use '_' in block definitions")
			}
			if (stmt.name === 'BLOCK_DEF') {
				const id = stmt.id.val
				if (reserved.local(id))
					err(id + " is a reserved keyword")
				if (stmt.inputs.some(o => o.name !== 'ID'))
					err("Invalid arguments in block definition. Use only IDs")
				scope.add(id, {
					kind: 'block',
					inputsN: stmt.inputs.length,
					outputsN: stmt.outputs.length,
					used: topLevel // Any top-level block can be the entry point.
				})
				return
			}

			for (const output of stmt.outputs) {
				if (output.init) {
					if (topLevel)
						err("Cannot use '@' in constant definitions")
					continue
				}
				const id = output.val
				if (reserved.local(id))
					err(id + " is a reserved keyword")
				const item = scope.local(id)
				if (item?.kind === 'port_in')
					err("Input ports cannot be assigned: " + id)
				if (item?.kind === 'port_out') {
					if (item.assigned)
						err("Output ports can be assigned only once: " + id)
					item.assigned = true
				}
				else
					scope.add(id, { kind: topLevel ? 'const' : 'var', used: false })
			}
		}
	}

	function checkInitializer(scope, id) {
		const item = scope.local(id)
		if (!item)
			err("Cannot set initial value of undefined: " + id)
		if (item.kind === 'block')
			err("Cannot set initial value of a block: " + id)
		if (item.kind === 'port_in')
			err("Cannot set initial value of input ports: " + id)
		if (item.hasInit)
			err("Cannot set initial value of variables more than once: " + id)
		item.hasInit = true
	}

	function checkExpression(scope, expr, bindings, outputs = 1) {
		if (expr.name === 'CALL_EXPR')
			checkCall(scope, expr, bindings, outputs)
		else if (outputs !== 1)
			err("Expression has one output but assignment expects " + outputs)
		else if (expr.name === 'ID') {
			const item = scope.elements[expr.val]
			if (!item)
				err("ID not found: " + expr.val + ". Scope: \n" + scope)
			if (item.kind === 'block' || item.kind === 'builtin')
				err("Unexpected identifier in expression: " + expr.val)
			item.used = true
		}
		for (const arg of expr.args || [])
			checkExpression(scope, arg, bindings)
	}

	function checkCall(scope, expr, bindings, outputs) {
		const id = expr.id.val
		const item = scope.elements[id]
		const inputs = item ? item.inputsN : arity.get(id)
		if (!item) {
			if (outputs !== 1)
				err("External function " + id + " has one output but assignment expects " + outputs)
			if (inputs === undefined && !Object.hasOwn(bindings, id))
				warn("Using unknown external function " + id)
			expr.kind = 'FUNC_CALL'
		} else {
			if (item.kind !== 'block' && item.kind !== 'builtin')
				err(id + " is not callable")
			if (item.outputsN !== outputs)
				err(id + " requires " + item.outputsN + " outputs while " + outputs + " were provided")
			item.used = true
			expr.kind = item.kind === 'builtin' ? 'DELAY1_EXPR' : 'BLOCK_CALL'
		}
		if (inputs !== undefined && inputs !== expr.args.length)
			err(id + " requires " + inputs + (inputs === 1 ? " input" : " inputs") + ", got " + expr.args.length)
	}

	function warn(message) {
		console.warn("***Warning*** ", message)
	}

	function err(message) {
		throw new Error("***Error*** " + message)
	}

	exports.validate = validate
}())
