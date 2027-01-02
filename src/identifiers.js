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

const { err } = require('./semantics')

const commonKeywords = `auto break case char const continue default do double else enum extern float
	for goto if inline int long register return short signed sizeof static struct
	switch typedef union unsigned void volatile while`.split(/\s+/)
const cOnly = `restrict _Alignas _Alignof _Atomic _Bool _Complex _Generic _Imaginary
	_Noreturn _Static_assert _Thread_local`.split(/\s+/)
const cppOnly = `alignas alignof and and_eq asm bitand bitor bool catch char8_t char16_t char32_t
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
const matlabKeywords = `break case catch classdef continue else elseif end for function global
	if otherwise parfor persistent return spmd switch try while`.split(/\s+/)

const methods = ['reset', 'setSampleRate', 'process']
const jsMembers = [...methods, 'init', '__proto__']
// C headers are also included from C++.
const fixedWidth = ['int32_t', 'uint32_t']
const cNames = [...commonKeywords, ...cOnly, ...cppOnly, ...fixedWidth]
const targets = {
	C:   { keywords: cNames, reserved: ['memcmp'], fields: cNames },
	cpp: { keywords: [...commonKeywords, ...cppOnly, ...fixedWidth], reserved: methods },
	d:   { keywords: dKeywords, reserved: methods },
	js: {
		keywords: jsKeywords,
		reserved: [...jsMembers, 'Map', 'Math', 'Object', 'Number', 'Plugin', 'PluginProcessor',
			'AudioWorkletProcessor', 'registerProcessor'],
		fields: jsMembers
	},
	MATLAB: {
		keywords: matlabKeywords,
		reserved: ['length', 'zeros', 'mod', 'rem', 'int64', 'double', 'single',
			'fix', 'bitand', 'min', 'max', 'abs']
	}
}

// The processor typedef shares a namespace with all functions declared by
// the included C headers, even those the processor never calls.
const mathNames = `acos asin atan atan2 cos sin tan acosh asinh atanh cosh sinh tanh
	exp exp2 expm1 frexp ilogb ldexp log log10 log1p log2 logb modf scalbn scalbln
	cbrt fabs hypot pow sqrt erf erfc lgamma tgamma ceil floor nearbyint rint
	lrint llrint round lround llround trunc fmod remainder remquo copysign nan
	nextafter nexttoward fdim fmax fmin fma`.split(/\s+/).flatMap(name => [name, name + 'f', name + 'l'])
const stringNames = `memcpy memmove strcpy strncpy strcat strncat memcmp strcmp
	strcoll strncmp strxfrm memchr strchr strcspn strpbrk strrchr strspn strstr
	strtok memset strerror strlen`.split(/\s+/)

function checkCHeaders({ name: entry, loc }, headers) {
	if (headers.includes('math.h') && mathNames.includes(entry))
		err('C block name conflicts with math.h: ' + entry, loc)
	if (headers.includes('string.h') && stringNames.includes(entry))
		err('C block name conflicts with string.h: ' + entry, loc)
}

function identifiers(target, { name: entry, loc }, controls, symbols) {
	const { keywords, reserved, fields } = targets[target]
	// Only the AudioWorklet has a fixed name independent of the entry.
	if ((target !== 'js' && keywords.includes(entry)) || (target === 'MATLAB' && entry.startsWith('_')))
		err('invalid ' + target + ' block name: ' + entry, loc)

	const accessors = target === 'cpp' || target === 'd'
		? controls.flatMap(c => ['get' + c, 'set' + c]) : []
	if (accessors.includes('setSampleRate'))
		err(target + ' reserves the control name SampleRate for setSampleRate()', loc)
	if (target === 'cpp' && (methods.includes(entry) || accessors.includes(entry)))
		err('C++ block name conflicts with a processor method: ' + entry, loc)

	const names = new Set([entry, 'fs', 'instance', 'sample_rate', 'sampleRate', 'value',
		...keywords, ...reserved, ...accessors])
	const parameter = c => entry + '_param_' + c
	if (target === 'C')
		for (const c of controls)
			names.add(parameter(c))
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

	return { unique, control, parameter }
}

module.exports = { identifiers, checkCHeaders }
