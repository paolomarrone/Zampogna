const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const zampogna = require('../src/zampogna')
const bundle = require('../scripts/gen-web')

test('inlined predicates use floating-point arithmetic', () => {
	const source = 'y = ratio(x) { y = (x > 0) / ((x > 1) + (x > 2)); }'
	for (const target of ['C', 'cpp', 'd']) {
		const code = zampogna.compile(source, 'ratio', target).at(-1).str
		assert.equal(code.match(/\? 1\.0f : 0\.0f/g)?.length, 3, target)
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
