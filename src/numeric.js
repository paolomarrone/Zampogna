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
	const c = target === 'C'
	const cpp = target === 'cpp'
	const js = target === 'js'
	const matlab = target === 'MATLAB'
	const d = target === 'd'
	const integer = c || cpp ? 'int32_t' : 'int'
	const helpers = []
	const names = new Map()

	function type(t) {
		if (t === 'int')
			return integer
		if (t === 'bool' && c)
			return 'unsigned char'
		return t
	}

	function literal(n, type = 'float') {
		if (type === 'bool')
			return c ? String(n) : String(Boolean(n))
		if (type === 'int')
			return n === -2147483648 ? '(-2147483647 - 1)' : String(n)
		const single = !matlab && !js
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

	// Emit a helper only if the graph uses it. Its arguments are evaluated once.
	function call(key, parameters, body, args) {
		if (!names.has(key)) {
			const name = unique('crm_' + key)
			names.set(key, name)
			if (matlab)
				helpers.push('function y = ' + name + '(' + parameters + ')\n' + body + '\nend')
			else {
				const prefix = d ? 'private static int ' : 'static inline int32_t '
				helpers.push(prefix + name + '(' + parameters + ') {\n' + body + '\n}')
			}
		}
		return names.get(key) + '(' + args.join(', ') + ')'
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
		if (to === 'float') {
			if (js)
				return 'Math.fround(' + x + ')'
			if (matlab)
				return 'double(single(' + x + '))'
			return (d ? 'cast(float)(' : '(float)(') + x + ')'
		}

		// Truncate toward zero. Saturate before converting to avoid an
		// out-of-range C cast, and map NaN to zero on every target.
		if (js)
			return '(Math.max(-2147483648, Math.min(2147483647, ' + x + ')) | 0)'
		if (matlab)
			return 'double(int32(fix(' + x + ')))'
		return call('int', 'float x',
			'\tif (x != x) return 0;\n' +
			'\tif (x >= 2147483648.0f) return 2147483647;\n' +
			'\tif (x <= -2147483648.0f) return -2147483647 - 1;\n' +
			'\treturn ' + (d ? 'cast(int)x' : '(int32_t)x') + ';', [x])
	}

	function builtin(name, args) {
		if (js) {
			const expr = 'Math.' + name + '(' + args.join(', ') + ')'
			return name === 'abs' ? '(' + expr + ' | 0)' : expr
		}
		if (matlab) {
			const expr = name + '(' + args.join(', ') + ')'
			return name === 'abs' ? wrap(expr) : expr
		}
		if (name === 'abs')
			return call('abs', integer + ' a',
				'\tif (a == (-2147483647 - 1)) return a;\n\treturn a < 0 ? -a : a;', args)
		const cmp = name === 'min' ? '<' : '>'
		return call(name, integer + ' a, ' + integer + ' b', '\treturn a ' + cmp + ' b ? a : b;', args)
	}

	function divide(op, a, b) {
		if (js)
			return '((' + a + ' ' + op + ' ' + b + ') | 0)'
		const div = op === '/'
		const key = div ? 'div' : 'rem'
		if (matlab) {
			// A negative multiple can give rem() a negative zero. Ints have one zero.
			const result = div ? wrap('fix(a / b)') : 'rem(a, b) + 0'
			return call(key, 'a, b', '  if b == 0\n    y = 0;\n  else\n    y = ' +
				result + ';\n  end', [a, b])
		}
		return call(key, integer + ' a, ' + integer + ' b',
			'\tif (b == 0) return 0;\n' +
			'\tif (a == (-2147483647 - 1) && b == -1) return ' + (div ? 'a' : '0') + ';\n' +
			'\treturn a ' + op + ' b;', [a, b])
	}

	function wrap(x) {
		return '(mod(' + x + ' + 2147483648, 4294967296) - 2147483648)'
	}

	function arithmetic(op, a, b) {
		if (op === '/' || op === '%')
			return divide(op, a, b)
		if (js && op === '*')
			return 'Math.imul(' + a + ', ' + b + ')'
		if (matlab && op === '*')
			return wrap('double(bitand(int64(' + a + ') * int64(' + b + '), int64(4294967295)))')
		// Unsigned arithmetic avoids signed overflow in C and C++.
		if (c || cpp)
			return '((int32_t)((uint32_t)(' + a + ') ' + op + ' (uint32_t)(' + b + ')))'
		const expr = '(' + a + ' ' + op + ' ' + b + ')'
		if (matlab)
			return wrap(expr)
		return js ? '(' + expr + ' | 0)' : expr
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
			throw new Error("Unexpected block operation: " + node.op)
		if (node.type === 'int')
			return arithmetic(op, ...args)
		return '(' + args[0] + ' ' + op + ' ' + args[1] + ')'
	}

	return { type, literal, cast, expression, helpers }
}

module.exports = { numbers }
