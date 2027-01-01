const test = require('node:test')
const assert = require('node:assert/strict')
const { compile } = require('../src/zampogna')

test('Tibia wraps the C processor and keeps controls in block order', () => {
	const source = 'l, r = stereo(x, y, gain, switch) { l = tan(x) * gain; r = y * switch; }'
	const options = {
		controls: ['switch', 'gain'], initial: { gain: '0.5' },
		bindings: { tan: 'fast_tan' }, headers: ['fast.h']
	}
	const files = compile(source, 'stereo', 'tibia', options)
	assert.deepEqual(files.slice(0, 2), compile(source, 'stereo', 'C', options))
	const [, , plugin, json] = files
	assert.equal(plugin.name, 'plugin.h')
	assert.match(plugin.str, /stereo_process\(instance, inputs\[0\], inputs\[1\], outputs\[0\], outputs\[1\], /)
	assert.equal(json.name, 'product.json')
	const { product } = JSON.parse(json.str)
	assert.equal(product.bundleName, 'stereo')
	assert.deepEqual(product.buses.map(b => [b.direction, b.channels]), [['input', 'stereo'], ['output', 'stereo']])
	assert.deepEqual(product.parameters.map(p => [p.id, p.defaultValue]), [['gain', 0.5], ['switch', 0]])
})

test('Tibia control ranges include the initial values', () => {
	const options = { controls: ['a', 'b'], initial: { a: '-6', b: 2 } }
	const [, , , json] = compile('y = mix(x, a, b) { y = a * x + b; }', 'mix', 'tibia', options)
	const { parameters } = JSON.parse(json.str).product
	assert.deepEqual(parameters.map(p => [p.minimum, p.defaultValue, p.maximum]), [[-6, -6, 1], [0, 2, 2]])
})

test('Tibia generators have no input bus and can have more than two outputs', () => {
	const source = 'a, b, c = source() { a = 1.0; b = 2.0; c = 3.0; }'
	const [, , plugin, json] = compile(source, 'source', 'tibia')
	assert.doesNotMatch(plugin.str, /inputs\[/)
	const { buses, parameters } = JSON.parse(json.str).product
	assert.deepEqual(parameters, [])
	assert.equal(buses.length, 3)
	assert.ok(buses.every(b => b.direction === 'output' && b.channels === 'mono'))
})

test('block and control names cannot collide with the Tibia API', () => {
	function gain(name, control) {
		const source = `y = ${name}(x, ${control}) { y = x * ${control}; }`
		return compile(source, name, 'tibia', { controls: [control] })
	}
	for (const name of ['plugin', 'Plugin', 'plugin_api', 'plugin_callbacks', 'plugin_init', 'plugin_parameter_g'])
		assert.throws(() => gain(name, 'g'), /reserves the block name/)
	assert.throws(() => gain('amp', '_count'), /reserves the control name/)
	assert.doesNotThrow(() => gain('plugin_gain', 'g'))
})
