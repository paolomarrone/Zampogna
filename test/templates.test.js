const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const zampogna = require('../src/zampogna')
const bundle = require('../scripts/gen-web')
const { loadProcessor, renderBlock } = require('./processor')

test('inlined predicates use floating-point arithmetic', () => {
	const source = 'y = ratio(x) { y = float(x > 0.0) / (float(x > 1.0) + float(x > 2.0)); }'
	for (const target of ['C', 'cpp', 'd']) {
		const code = zampogna.compile(source, 'ratio', target).at(-1).str
		assert.equal(code.match(/\? 1\.0f : 0\.0f/g)?.length, 3, target)
	}
})

test('only the selected target constrains the entry name', () => {
	for (const [target, name] of [['C', 'restrict'], ['cpp', 'class'], ['d', 'real'], ['MATLAB', '_gain']]) {
		const source = `y = ${name}(x) { y = x; }`
		assert.throws(() => zampogna.compile(source, name, target), /block name/)
		assert.doesNotThrow(() => zampogna.compile(source, name, 'js'))
	}
})

test('C header guards and parameter IDs preserve the entry name', () => {
	for (const entry of ['eq3', 'EQ3']) {
		const id = `${entry}_param_bass`
		const source = `y = ${entry}(x, bass) { ${id} = 1.0 + 2.0; y = x * bass + ${id}; }`
		const options = { controls: ['bass'], optimizations: false }
		const [header, code] = zampogna.compile(source, entry, 'C', options)
		assert.ok(header.str.startsWith(`#ifndef CRM_${entry}_H\n#define CRM_${entry}_H\n`))
		assert.ok(header.str.includes(`${id},`))
		assert.ok(code.str.includes(`static const float ${id}_ =`))
	}
})

test('C processor names must be valid in both the C implementation and the C++ header', () => {
	for (const entry of ['_Atomic', 'class', 'sin', 'cosf', 'fminl', 'acos']) {
		const source = `y = ${entry}(x) { y = tan(x); }`
		assert.throws(() => zampogna.compile(source, entry, 'C'), /block name/)
	}
	const source = 'y = sin(x) { y = x; }'
	assert.doesNotThrow(() => zampogna.compile(source, 'sin', 'C'))
	assert.throws(() => zampogna.compile(source, 'sin', 'C', { headers: ['math.h'] }), /math\.h/)
})

test('C checks string.h names after deciding which controls need change tracking', () => {
	const source = 'y = memcmp(x, k) { y = x * (k + 1.0); }'
	assert.doesNotThrow(() => zampogna.compile(source, 'memcmp', 'C'))
	assert.throws(() => zampogna.compile(source, 'memcmp', 'C', { controls: ['k'] }), /string\.h/)
})

test('C parameter names can be C++ keywords', () => {
	const source = 'y = amp(x, char8_t) { y = x * char8_t; }'
	const [header] = zampogna.compile(source, 'amp', 'C', { controls: ['char8_t'] })
	assert.match(header.str, /amp_param_char8_t,/)
	assert.match(header.str, /float char8_t_;/)
})

test('only controls used by cached computations need change tracking', () => {
	const source = 'y = mix(x, a, b) { y = x * a + b * b; }'
	const options = { controls: ['a', 'b'] }
	for (const target of ['C', 'cpp', 'd', 'js']) {
		const code = zampogna.compile(source, 'mix', target, options).at(-1).str
		assert.doesNotMatch(code, /a_CHANGED|a_z1/)
		assert.match(code, /b_CHANGED/)
	}
	const p = loadProcessor(zampogna.compile(source, 'mix', 'js', options), 48000)
	p.instance.b = 2
	for (const a of [1, 3]) {
		p.instance.a = a
		assert.deepEqual(renderBlock(p, [[2]])[0], Float32Array.of(2 * a + 4))
	}
})

test('control fields cannot shadow generated accessors', () => {
	const source = 'y = mix(x, g, setg, getg) { y = x * (g + setg + getg); }'
	for (const target of ['cpp', 'd']) {
		const options = { controls: ['g', 'setg', 'getg'] }
		const code = zampogna.compile(source, 'mix', target, options).at(-1).str
		assert.match(code, /getsetg\(\)\s*\{\s*return setg_;/)
		assert.match(code, /getgetg\(\)\s*\{\s*return getg_;/)
		assert.throws(() => zampogna.compile('y = gain(SampleRate) { y = SampleRate; }',
			'gain', target, { controls: ['SampleRate'] }), /setSampleRate/)
	}
	assert.throws(() => zampogna.compile('y = process(x) { y = x; }', 'process', 'cpp'), /method: process/)
})

test('AudioWorklet constants cannot hide registration globals', () => {
	const source = `y = gain(x) {
		registerProcessor = 2.0 * 3.0
		AudioWorkletProcessor = 2.0 + 3.0
		y = x * registerProcessor * AudioWorkletProcessor
	}`
	const files = zampogna.compile(source, 'gain', 'js', { optimizations: false })
	const p = loadProcessor(files, 48000)
	assert.deepEqual(renderBlock(p, [[1]])[0], Float32Array.of(30))
})

test('AudioWorklet messages cannot replace the processor', () => {
	const files = zampogna.compile('y = echo(x) { y = delay1(x); }', 'echo', 'js')
	const p = loadProcessor(files, 48000)
	renderBlock(p, [[3]])
	p.port.onmessage({ data: { type: 'changeInstance' } })
	assert.deepEqual(renderBlock(p, [[4]])[0], Float32Array.of(3))
})

test('the browser demo requests the input channels and displays the actual defaults', () => {
	const source = 'y = mix(l, r, a, b) { y = a * l + b * r; }'
	const options = { controls: ['a', 'b'], initial: { a: -6, b: 2 } }
	const [html] = zampogna.compile(source, 'mix', 'js', options)
	assert.match(html.str, /channelCount: 2,\s*channelCountMode: "explicit"/)
	assert.match(html.str, /min="-6" max="1" value="-6"/)
	assert.match(html.str, /min="0" max="2" value="2"/)
})

test('VST2 sample rate changes preserve delay state', () => {
	const source = 'y = previous(x) { y = delay1(x); }'
	const wrapper = zampogna.compile(source, 'previous', 'VST2').at(-1).str
	assert.match(wrapper, /AudioEffectX::setSampleRate\(sampleRate\)/)
	assert.match(wrapper, /instance\.setSampleRate\(sampleRate\)/)
	assert.doesNotMatch(wrapper, /instance\.reset\(\)/)
})

test('shared negative zero defaults are literals in the C++ header', () => {
	const source = 'y = gain(x, g, h) { y = x * (g + h); }'
	const options = { controls: ['g', 'h'], initial: { g: -0, h: -0 } }
	const [header] = zampogna.compile(source, 'gain', 'cpp', options)
	assert.match(header.str, /float g = -0\.0f;/)
	assert.match(header.str, /float h = -0\.0f;/)
})

test('C and C++ read a shared outer control test once per buffer', () => {
	const source = `a, b = probe(x, bool on) {
		a = if (on) { a = x; } else { a = -x; }
		u = a * a
		b = if (on) { b = u + x; } else { b = u - x; }
	}`
	for (const target of ['C', 'cpp', 'VST2', 'tibia']) {
		const [, code] = zampogna.compile(source, 'probe', target, { controls: ['on'] })
		const [before, loop] = code.str.split('for (int ')
		const loads = Array.from(before.matchAll(/const (?:bool|unsigned char) (\w+) = (?:instance->)?on;/g), m => m[1])
		assert.equal(loads.length, 1, target)
		const branch = `if (${loads[0]})`
		assert.deepEqual(loop.match(/if \(\w+\)/g), [branch, branch], target)
	}
})

test('C and C++ leave audio and nested tests in the sample loop', () => {
	const source = `y = probe(x, bool mode) {
		y = if (bool(x)) {
			y = if (mode) { y = x; } else { y = -x; }
		} else { y = 0.0; }
	}`
	for (const target of ['C', 'cpp']) {
		const [, code] = zampogna.compile(source, 'probe', target, { controls: ['mode'] })
		const [, loop] = code.str.split('for (int ')
		assert.match(loop, /const (?:bool|unsigned char) (\w+) = \(x\[i\] != 0\);[^{}]*if \(\1\) \{\s*if \((?:instance->)?mode\)/, target)
	}
})

test('C and C++ load and store each delay once per buffer', () => {
	const source = 'y = previous(x) { y = delay1(x); }'
	for (const target of ['C', 'cpp', 'VST2', 'tibia']) {
		const [, code] = zampogna.compile(source, 'previous', target, { initial: { x: 3 } })
		const [before, samples] = code.str.split('for (int ')
		const [loop, after] = samples.split('}')
		const load = before.match(/float (\w+) = ((?:instance->)?_delayed_\d+);/)
		assert.ok(load, target)
		const [, local, field] = load
		assert.ok(before.slice(0, load.index).includes(`${field} = 3.0f;`), target)
		assert.doesNotMatch(loop, /\b_delayed_\d+\b/, target)
		assert.ok(loop.includes(`y = ${local};`), target)
		assert.ok(loop.includes(`${local} = x[i];`), target)
		assert.ok(after.includes(`${field} = ${local};`), target)
	}
})

test('precompiled browser templates match Node without runtime code generation', async () => {
	const browser = vm.createContext({}, { codeGeneration: { strings: false } })
	vm.runInContext(await bundle(), browser)
	const source = 'y = amp(x, gain) { y = tanh(gain * delay1(x)); }'
	const options = { controls: ['gain'], initial: { gain: 0.5 } }
	for (const target of zampogna.targets) {
		const files = browser.zampogna.compile(source, 'amp', target, options)
		assert.deepEqual(structuredClone(files), zampogna.compile(source, 'amp', target, options), target)
	}
})
