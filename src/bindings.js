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

const arity = new Map([
	['sin', 1], ['cos', 1], ['tan', 1], ['atan', 1], ['atan2', 2], ['tanh', 1],
	['exp', 1], ['log', 1], ['log2', 1], ['log10', 1], ['pow', 2], ['sqrt', 1],
	['abs', 1], ['floor', 1], ['ceil', 1], ['min', 2], ['max', 2]
])

const identifier = /^[a-zA-Z_]\w*$/
const qualified = /^(::)?[a-zA-Z_]\w*(::[a-zA-Z_]\w*)*$/
const dotted = /^[a-zA-Z_]\w*(\.[a-zA-Z_]\w*)*$/

function floatName(id) {
	return id === 'min' || id === 'max' ? 'f' + id : id
}

const c = { symbol: identifier, header: 'math.h', math: id => id === 'abs' ? 'fabsf' : floatName(id) + 'f' }
const cpp = { symbol: qualified, header: 'cmath', math: id => 'std::' + floatName(id) }
const targets = {
	C: c, yaaaeapa: c,
	cpp, VST2: cpp,
	d: { symbol: dotted, math: id => 'std.math.' + floatName(id) },
	js: { symbol: dotted, math: id => 'Math.' + id },
	MATLAB: { symbol: dotted, math: id => id === 'pow' ? 'power' : id }
}

function checkOptions(target, { bindings = {}, headers = [] } = {}) {
	if (!Object.hasOwn(targets, target))
		throw new Error('Unsupported target: ' + target)
	const { symbol, header } = targets[target]
	if (!bindings || typeof bindings !== 'object' || Array.isArray(bindings))
		throw new Error('Expected bindings to be an object')
	for (const [key, name] of Object.entries(bindings))
		if (!identifier.test(key) || typeof name !== 'string' || !symbol.test(name))
			throw new Error('Invalid function binding: ' + key + '=' + name)
	if (!Array.isArray(headers) || headers.some(h => typeof h !== 'string' || !h.trim() || /[<>"\r\n\0]/.test(h)))
		throw new Error('Invalid header list')
	if (headers.length && !header)
		throw new Error('Headers require a C or C++ target')
}

// Only live calls need target symbols and standard library dependencies.
function resolve(target, nodes, { bindings = {}, headers = [] } = {}) {
	const { math: mathName, header } = targets[target]
	const symbols = new Map()
	let math = false
	for (const { op, name } of nodes) {
		if (op !== 'EXTERNAL_FUNC_CALL' || symbols.has(name))
			continue
		if (Object.hasOwn(bindings, name))
			symbols.set(name, bindings[name])
		else if (arity.has(name)) {
			symbols.set(name, mathName(name))
			math = true
		} else
			symbols.set(name, name)
	}
	if (math && header)
		headers = [header, ...headers]
	return { symbols, headers: [...new Set(headers)], math }
}

module.exports = { arity, checkOptions, resolve }
