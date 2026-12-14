const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const zampogna = require('../src/zampogna')
const bundle = require('../scripts/gen-web')

test('precompiled browser templates match Node without runtime code generation', async () => {
	const browser = vm.createContext({}, { codeGeneration: { strings: false } })
	vm.runInContext(await bundle(), browser)
	const source = 'y = amp(x, gain) { y = tanh(gain * x); }'
	const options = { controls: ['gain'], initial: { gain: 0.5 } }
	for (const target of ['C', 'cpp', 'VST2', 'yaaaeapa', 'MATLAB', 'js', 'd']) {
		const files = browser.zampogna.compile(source, 'amp', target, options)
		assert.deepEqual(structuredClone(files), zampogna.compile(source, 'amp', target, options), target)
	}
})
