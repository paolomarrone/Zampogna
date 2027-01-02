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

const { arity } = require('./bindings')

const operators = {
	PLUS_EXPR:          '+',
	MINUS_EXPR:         '-',
	TIMES_EXPR:         '*',
	DIV_EXPR:           '/',
	MOD_EXPR:           '%',
	UPLUS_EXPR:         '+',
	UMINUS_EXPR:        '-',

	OR_EXPR:            '||',
	AND_EXPR:           '&&',
	NOT_EXPR:           '!',

	EQUAL_EXPR:         '==',
	NOTEQUAL_EXPR:      '!=',
	LESS_EXPR:          '<',
	LESSEQUAL_EXPR:     '<=',
	GREATER_EXPR:       '>',
	GREATEREQUAL_EXPR:  '>='
}

// Literals and initial input values must fit without conversion.
function validNumber(type, value) {
	if (!Number.isFinite(value))
		return false
	if (type === 'int')
		return (value | 0) === value
	if (type === 'bool')
		return value === 0 || value === 1
	return true
}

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
			err('identifier assigned twice: ' + id, item.loc)
		this.elements[id] = item
	}
}

// These operations must stay inside the branch that makes them valid.
function canTrap(op, type) {
	return type === 'int' && (op === 'DIV_EXPR' || op === 'MOD_EXPR' || op === 'CAST_EXPR')
}

function expect(actual, expected, where, loc) {
	if (actual !== expected)
		err('type mismatch in ' + where + ': expected ' + expected + ', got ' + actual, loc)
}

const unusedNames = { port_in: 'input', var: 'variable', const: 'constant', block: 'block' }

function validate(root, bindings = {}, scopes) {
	const reserved = new Scope('_reserved_')
	reserved.add('delay1', { kind: 'builtin', inputsN: 1 })
	const program = new Scope('_program_', reserved)
	scopes?.push(reserved, program)
	checkBody(program, root.stmts)

	function checkBlock(parent, block) {
		const scope = new Scope(block.id.val, parent)
		scopes?.push(scope)
		for (const { val, type, loc } of block.inputs)
			scope.add(val, { kind: 'port_in', type, loc, used: false })
		for (const { val, type, loc } of block.outputs)
			scope.add(val, { kind: 'port_out', type, loc })
		checkBody(scope, block.body)
	}

	function checkBody(scope, body) {
		// Bind the entire scope before resolving forward references and @ values.
		for (const stmt of body)
			declare(scope, stmt)

		for (const stmt of body) {
			switch (stmt.name) {
				case 'ASSIGNMENT': {
					for (const output of stmt.outputs)
						if (output.init)
							output.type = checkInitializer(scope, output)
					const types = expression(scope, stmt.expr, stmt.outputs.length)
					for (const [i, output] of stmt.outputs.entries())
						if (output.val !== '_')
							expect(types[i], output.type, 'assignment to ' + (output.init ? '@' : '') + output.val, output.loc)
					break
				}
				case 'IF_THEN_ELSE':
					expect(expression(scope, stmt.condition)[0], 'bool', 'if condition', stmt.condition.loc)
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
				err('output port not assigned: ' + id, item.loc)
			if (item.used === false)
				warn('unused ' + unusedNames[item.kind] + ' ' + id, item.loc)
		}
	}

	function declare(scope, stmt) {
		const topLevel = scope === program
		if (stmt.name !== 'ASSIGNMENT') {
			for (const output of stmt.outputs) {
				if (output.init)
					err("cannot use '@' in block definitions", output.loc)
				if (output.val === '_')
					err("cannot use '_' in block definitions", output.loc)
			}
		}
		if (stmt.name === 'BLOCK_DEF') {
			const { val: id, loc } = stmt.id
			if (reserved.local(id))
				err(id + ' is a reserved keyword', loc)
			for (const input of stmt.inputs)
				if (input.name !== 'ID')
					err('expected an input name in block definition', input.loc)
			for (const port of [...stmt.inputs, ...stmt.outputs])
				port.type = port.declared || 'float'
			const signature = stmt.inputs.map(p => p.type).join(', ')
			stmt.key = id + '(' + signature + ')'
			let group = scope.local(id)
			if (!group) {
				group = { kind: 'block', signatures: new Map(), loc, used: topLevel }
				scope.add(id, group)
			}
			if (group.kind !== 'block' || group.signatures.has(signature))
				err('identifier assigned twice: ' + stmt.key, loc)
			group.signatures.set(signature, stmt)
			return
		}

		for (const output of stmt.outputs) {
			const { val: id, loc } = output
			if (output.init) {
				if (topLevel)
					err("cannot use '@' in constant definitions", loc)
				continue
			}
			if (reserved.local(id))
				err(id + ' is a reserved keyword', loc)
			const item = scope.local(id)
			if (item?.kind === 'port_in')
				err('input ports cannot be assigned: ' + id, loc)
			if (item?.kind === 'port_out') {
				if (output.declared)
					err('output type already declared: ' + id, loc)
				output.type = item.type
				if (item.assigned)
					err('output ports can be assigned only once: ' + id, loc)
				item.assigned = true
			} else {
				output.type = output.declared || 'float'
				scope.add(id, { kind: topLevel ? 'const' : 'var', type: output.type, loc, used: false })
			}
		}
	}

	function expression(scope, expr, outputs = 1) {
		if (expr.declared)
			err('unexpected declaration in expression: ' + expr.val, expr.loc)
		const args = (expr.args || []).map(arg => expression(scope, arg)[0])
		switch (expr.name) {
			case 'ID': {
				const item = scope.elements[expr.val]
				if (!item)
					err('undefined identifier: ' + expr.val, expr.loc)
				if (!item.type)
					err('unexpected identifier in expression: ' + expr.val, expr.loc)
				item.used = true
				expr.types = [item.type]
				break
			}
			case 'SAMPLERATE':
				expr.types = ['float']
				break
			case 'NUMBER':
				if (!validNumber(expr.types[0], expr.val))
					err('invalid number: ' + expr.val, expr.loc)
				break
			case 'CAST_EXPR':
				break
			case 'CALL_EXPR':
				expr.types = checkCall(scope, expr, args, bindings)
				break
			default:
				expr.types = [operatorType(expr, args)]
		}
		if (expr.types.length !== outputs) {
			const name = expr.id?.val || 'expression'
			const count = expr.types.length === 1 ? 'one output' : expr.types.length + ' outputs'
			err(name + ' has ' + count + ' but assignment expects ' + outputs, expr.loc)
		}
		return expr.types
	}
}

function checkInitializer(scope, { val: id, loc }) {
	const item = scope.local(id)
	if (!item)
		err('cannot set initial value of undefined: ' + id, loc)
	if (item.kind === 'block')
		err('cannot set initial value of a block: ' + id, loc)
	if (item.kind === 'port_in')
		err('cannot set initial value of input ports: ' + id, loc)
	if (item.hasInit)
		err('cannot set initial value of variables more than once: ' + id, loc)
	item.hasInit = true
	return item.type
}

function operatorType({ name, loc, args }, types) {
	const op = operators[name]
	if (op === '!' || op === '&&' || op === '||' || op === '%') {
		const required = op === '%' ? 'int' : 'bool'
		for (const [i, type] of types.entries())
			expect(type, required, op, args[i].loc)
		return required
	}
	const [a, b] = types
	const equality = op === '==' || op === '!='
	if (!equality && (a === 'bool' || b === 'bool'))
		err('numeric operands required in ' + op, loc)
	if (b)
		expect(b, a, op, args[1].loc)
	if (equality || op === '<' || op === '<=' || op === '>' || op === '>=')
		return 'bool'
	return a
}

// Resolve calls to the operation the graph will use.
function checkCall(scope, expr, args, bindings) {
	const id = expr.id.val
	const item = scope.elements[id]
	if (item?.kind === 'block') {
		const signature = args.join(', ')
		const block = item.signatures.get(signature)
		if (!block)
			err('no matching block: ' + id + '(' + signature + ')', expr.loc)
		item.used = true
		expr.name = 'BLOCK_CALL'
		expr.key = block.key
		return block.outputs.map(p => p.type)
	}
	if (item && item.kind !== 'builtin')
		err(id + ' is not callable', expr.loc)
	const inputs = item ? item.inputsN : arity.get(id)
	if (inputs !== undefined && inputs !== args.length) {
		const unit = inputs === 1 ? ' input' : ' inputs'
		err(id + ' requires ' + inputs + unit + ', got ' + args.length, expr.loc)
	}
	if (item) {
		expr.name = 'DELAY1_EXPR'
		return args
	}
	if (args[0] === 'int' && (id === 'min' || id === 'max' || id === 'abs')) {
		if (args.length === 2)
			expect(args[1], 'int', id, expr.args[1].loc)
		expr.name = id.toUpperCase() + '_EXPR'
		return ['int']
	}
	if (inputs === undefined && !Object.hasOwn(bindings, id))
		warn('unknown external function ' + id, expr.id.loc)
	expr.name = 'EXTERNAL_FUNC_CALL'
	for (const [i, type] of args.entries())
		expect(type, 'float', id, expr.args[i].loc)
	return ['float']
}

function diagnostic(loc, level, message) {
	return loc.file + ':' + loc.line + ': ' + level + ': ' + message
}

function warn(message, loc) {
	console.warn(diagnostic(loc, 'warning', message))
}

function err(message, loc, error = new Error()) {
	// Graphs supplied by callers may have no source locations.
	error.message = loc ? diagnostic(loc, 'error', message) : message
	if (loc)
		error.loc = loc
	throw error
}

module.exports = { validate, validNumber, operators, canTrap, err }
