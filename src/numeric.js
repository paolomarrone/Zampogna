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

const { operators } = require('./semantics')

// The audio and parameter interfaces carry numbers. Inside a processor
// every operation, including a read of delay state, has its source type.
function numbers(target, unique, symbols) {
	const c      = target === 'C'
	const cpp    = target === 'cpp'
	const d      = target === 'd'
	const js     = target === 'js'
	const matlab = target === 'MATLAB'

	const integer = c || cpp ? 'int32_t' : 'int'
	const helpers = []
	const names   = new Map()

	function type(t) {
		if (t === 'int')
			return integer
		if (t === 'bool' && c)
			return 'unsigned char'
		return t
	}

	function declaration(t, constant) {
		if (matlab)
			return ''
		if (js)
			return constant ? 'const ' : 'let '
		return (constant ? 'const ' : '') + type(t) + ' '
	}

	function literal(n, type = 'float') {
		if (type === 'bool')
			return c ? String(n) : String(Boolean(n))
		if (type === 'int')
			return n === -2147483648 ? '(-2147483647 - 1)' : String(n)
		const single = !matlab && !js
		const value = single ? Math.fround(n) : n
		if (!Number.isFinite(value))
			throw new Error('Invalid number: ' + n)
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

	function cast(to, from, x) {
		if (to === from)
			return x
		if (to === 'bool')
			return '(' + x + (matlab ? ' ~= 0)' : ' != 0)')
		if (from === 'bool') {
			if (matlab)
				return 'double(' + x + ')'
			if (js || to === 'int')
				return '(' + x + ' ? 1 : 0)'
			return '(' + x + ' ? 1.0f : 0.0f)'
		}
		if (js)
			return to === 'int' ? '(' + x + ' | 0)' : 'Math.fround(' + x + ')'
		if (matlab)
			return to === 'int' ? '(fix(' + x + ') + 0)' : 'double(single(' + x + '))'
		return (d ? 'cast' : '') + '(' + type(to) + ')(' + x + ')'
	}

	function builtin(name, args) {
		if (js || matlab) {
			const expr = (js ? 'Math.' : '') + name + '(' + args.join(', ') + ')'
			if (name !== 'abs')
				return expr
			return js ? '(' + expr + ' | 0)' : wrap(expr)
		}

		// Native helpers evaluate each operand once.
		if (!names.has(name)) {
			const id = unique('crm_' + name)
			const prefix = d ? 'private static int ' : 'static inline int32_t '
			const params = args.length === 1 ? integer + ' a' : integer + ' a, ' + integer + ' b'
			const body = name === 'abs'
				? '\tif (a == (-2147483647 - 1)) return a;\n\treturn a < 0 ? -a : a;'
				: '\treturn a ' + (name === 'min' ? '<' : '>') + ' b ? a : b;'
			helpers.push(prefix + id + '(' + params + ') {\n' + body + '\n}')
			names.set(name, id)
		}
		return names.get(name) + '(' + args.join(', ') + ')'
	}

	function wrap(x) {
		return '(mod(' + x + ' + 2147483648, 4294967296) - 2147483648)'
	}

	function arithmetic(op, a, b) {
		const expr = '(' + a + ' ' + op + ' ' + b + ')'
		if (js)
			return op === '*' ? 'Math.imul(' + a + ', ' + b + ')' : '(' + expr + ' | 0)'
		if (matlab) {
			// Normalize negative zero after truncation and remainder.
			if (op === '/')
				return '(fix(' + expr + ') + 0)'
			if (op === '%')
				return '(rem(' + a + ', ' + b + ') + 0)'
			if (op === '*')
				return wrap('double(bitand(int64(' + a + ') * int64(' + b + '), int64(4294967295)))')
			return wrap(expr)
		}
		if (d || op === '/' || op === '%')
			return expr
		// Unsigned arithmetic avoids signed overflow in C and C++.
		return '((int32_t)((uint32_t)(' + a + ') ' + op + ' (uint32_t)(' + b + ')))'
	}

	function expression(node, args, inputType) {
		switch (node.op) {
			case 'VAR':
				return args[0]
			case 'MIN_EXPR':
				return builtin('min', args)
			case 'MAX_EXPR':
				return builtin('max', args)
			case 'ABS_EXPR':
				return builtin('abs', args)
			case 'CAST_EXPR':
				return cast(node.type, inputType, args[0])
			case 'UMINUS_EXPR':
				if (node.type === 'int')
					return arithmetic('-', '0', args[0])
				return '-(' + args[0] + ')'
			case 'NOT_EXPR':
				return (matlab ? '~(' : '!(') + args[0] + ')'
			case 'EXTERNAL_FUNC_CALL':
				return symbols.get(node.name) + '(' + args.join(', ') + ')'
		}
		const op = matlab && node.op === 'NOTEQUAL_EXPR' ? '~=' : operators[node.op]
		if (!op)
			throw new Error('Unexpected block operation: ' + node.op)
		if (node.type === 'int')
			return arithmetic(op, ...args)
		return '(' + args[0] + ' ' + op + ' ' + args[1] + ')'
	}

	return { type, declaration, literal, cast, expression, helpers }
}

module.exports = { numbers }
