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

const cKeywords = `auto break case char const continue default do double else enum extern float
	for goto if inline int long register restrict return short signed sizeof static struct
	switch typedef union unsigned void volatile while _Bool _Complex _Imaginary`.split(/\s+/)
const cppKeywords = `alignas alignof and and_eq asm bitand bitor bool catch char16_t char32_t
	class compl concept consteval constexpr constinit const_cast co_await co_return co_yield
	decltype delete dynamic_cast explicit export false friend mutable namespace new noexcept
	not not_eq nullptr operator or or_eq private protected public reinterpret_cast requires
	static_assert static_cast template this thread_local throw true try typeid typename using
	virtual wchar_t xor xor_eq`.split(/\s+/)
const jsKeywords = `arguments await break case catch class const continue debugger default delete
	do else enum eval export extends false finally for function if implements import in
	instanceof interface let new null package private protected public return static super
	switch this throw true try typeof var void while with yield`.split(/\s+/)
const dKeywords = `abstract alias align asm assert auto body bool break byte case cast catch
	cdouble cent cfloat char class const continue creal dchar debug default delegate delete
	deprecated do double else enum export extern false final finally float for foreach
	foreach_reverse function goto idouble if ifloat immutable import in inout int interface
	invariant ireal is lazy long macro mixin module new nothrow null out override package
	pragma private protected public pure real ref return scope shared short static struct
	super switch synchronized template this throw true try typeid typeof ubyte ucent uint
	ulong union unittest ushort version void wchar while with`.split(/\s+/)
const matlabNames = `break case catch classdef continue else elseif end for function global
	if otherwise parfor persistent return spmd switch try while length zeros`.split(/\s+/)

const methods = ['reset', 'setSampleRate', 'process']
const jsMembers = [...methods, 'init', '__proto__']
// C headers are also included from C++.
const cNames = [...cKeywords, ...cppKeywords]
const c = { reserved: cNames, fields: cNames }
const cpp = { reserved: [...cNames, ...methods] }
const targets = {
	C: c, yaaaeapa: c, cpp, VST2: cpp,
	d: { reserved: [...dKeywords, ...methods] },
	js: {
		reserved: [...jsKeywords, ...jsMembers, 'Map', 'Object', 'Number', 'Plugin', 'PluginProcessor'],
		fields: jsMembers
	},
	MATLAB: { reserved: matlabNames }
}

function identifiers(target, entry, controls, symbols) {
	const { reserved, fields } = targets[target]
	const names = new Set([entry, 'fs', 'instance', 'sample_rate', 'sampleRate', 'value', ...reserved])
	for (const name of symbols.values())
		names.add(name.split(/[.:]/, 1)[0])

	function unique(name) {
		if (target === 'MATLAB' && name.startsWith('_'))
			name = 'z' + name
		while (names.has(name))
			name += '_'
		names.add(name)
		return name
	}

	// Reserve public fields first so a renamed control never hides another.
	const control = Object.create(null)
	for (const c of controls) {
		if (fields && !fields.includes(c)) {
			control[c] = c
			names.add(c)
		}
	}
	for (const c of controls)
		control[c] ??= unique(c)

	return { unique, control }
}

exports.identifiers = identifiers
