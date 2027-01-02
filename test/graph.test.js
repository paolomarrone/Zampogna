const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { buildGraph, flatten, inspect, compileGraph, compile } = require('../src/zampogna')
const bundle = require('../scripts/gen-web')
const { loadProcessor, renderBlock } = require('./processor')

function roundTrip(value) {
	const copy = JSON.parse(JSON.stringify(value))
	assert.deepEqual(copy, value)
	return copy
}

test('invalid input options cannot silently change rates or defaults', () => {
	assert.throws(() => buildGraph(null), /source text/)
	const flat = flatten(buildGraph('y = gain(x, a, b) { y = x * a + b; }'), 'gain')
	assert.throws(() => inspect(flat, { controls: 'ab' }), /controls.*array/)
	assert.throws(() => inspect(flat, { controls: ['a', 'a'] }), /Duplicate control: a/)
	assert.throws(() => inspect(flat, { initial: [] }), /initial.*object/)
	for (const a of [null, true, [1], '', ' ', Infinity])
		assert.throws(() => inspect(flat, { initial: { a } }), /Invalid initial value for a/)
})

test('one definition serves multiple entries and independent delay instances', () => {
	const source = `y = twice(x) { y = previous(previous(x)); }
		y = previous(x) { y = delay1(x); }`
	const program = buildGraph(source)
	const saved = roundTrip(program)
	const twice = program.definitions.find(d => d.name === 'twice')
	const previous = program.definitions.find(d => d.name === 'previous')
	const calls = twice.nodes.filter(n => n.op === 'BLOCK_CALL')
	assert.deepEqual(calls.map(n => n.definition), [previous.id, previous.id])

	const flat = flatten(saved, 'twice')
	const delays = flat.nodes.filter(n => n.op === 'DELAY1_EXPR')
	assert.equal(delays.length, 2)
	assert.equal(delays[0].origin, delays[1].origin)
	assert.notEqual(delays[0].instance, delays[1].instance)
	assert.ok(!flat.nodes.some(n => n.op === 'BLOCK_CALL'))

	const files = compileGraph(roundTrip(flat), 'js')
	const processor = loadProcessor(files, 48000)
	const [out] = renderBlock(processor, [Float32Array.of(1, 2, 3, 4)])
	assert.deepEqual(out, Float32Array.of(0, 0, 1, 2))
	assert.deepEqual(compileGraph(flatten(saved, 'previous'), 'C'), compile(source, 'previous', 'C'))
	assert.deepEqual(saved, program)
})

test('call ports and lexical captures survive serialization', () => {
	const source = `y = outer(x) {
		a, b = pair() { a = x; b = 2.0 * x; }
		y = inner(x) { l, r = pair(); y = r - l + x; }
		y = inner(3.0)
	}`
	const program = roundTrip(buildGraph(source))
	const inner = program.definitions.find(d => d.name === 'inner')
	const call = inner.nodes.find(n => n.op === 'BLOCK_CALL')
	assert.deepEqual(inner.nodes.find(n => n.name === 'l').inputs, [call.outputs[0]])
	assert.deepEqual(inner.nodes.find(n => n.name === 'r').inputs, [call.outputs[1]])

	const flat = roundTrip(flatten(program, 'outer'))
	const processor = loadProcessor(compileGraph(flat, 'js'), 48000)
	const [out] = renderBlock(processor, [Float32Array.of(4, 5)])
	assert.deepEqual(out, Float32Array.of(7, 8))
})

test('only reachable calls expand, and recursion leaves the definitions intact', () => {
	const source = `y = main(x) { y = x; }
		y = first(x) { y = second(x); }
		y = second(x) { y = first(x); }`
	const program = buildGraph(source)
	assert.throws(() => flatten(program, 'first'), /recursive block expansion: first/)
	const flat = flatten(program, 'main')
	assert.equal(flat.instances.length, 2)
	assert.deepEqual(program, buildGraph(source))
})

test('diagnostics keep source locations through graph serialization', () => {
	const options = { filename: 'osc.crm' }
	const recursive = roundTrip(buildGraph('y = f(x) {\n y = f(x)\n}', options))
	assert.throws(() => flatten(recursive, 'f'), /osc\.crm:2: error: recursive block expansion: f/)
	const loop = roundTrip(flatten(buildGraph('y = f() {\n y = delay1(y)\n}', options), 'f'))
	assert.throws(() => inspect(loop), /osc\.crm:2: error: loop in init scheduling: y -> delay1 -> y/)
	const reserved = roundTrip(flatten(buildGraph('# filter\ny = class(x) { y = x; }', options), 'class'))
	assert.throws(() => compileGraph(reserved, 'C'), /osc\.crm:2: error: invalid C block name: class/)
})

test('cycle diagnostics identify the active assignment and use Ciaramella names', () => {
	function check(source, message) {
		const program = buildGraph(source, { filename: 'loop.crm' })
		const flat = roundTrip(flatten(program, 'f'))
		assert.throws(() => inspect(flat), { message })
	}
	check('y = f(x) {\n y = delay1(s)\n s = x\n @s = s\n}',
		'loop.crm:4: error: loop in init scheduling: s -> s')
	check('int y = f(int x) {\n y = min(x, y)\n @y = 0\n}',
		'loop.crm:2: error: loop in scheduling: y -> min -> y')
	check('y = f(x) {\n t = if (x > 0.0) { t = y; } else { t = x; }\n y = t\n}',
		'loop.crm:2: error: loop in scheduling: t -> if -> t -> y -> t')
})

test('discarded inputs keep their channel and control indices', () => {
	const source = `y = right(l, r, a, b) {
		_ = delay1(l * a)
		y = r * b
	}`
	const flat = flatten(buildGraph(source), 'right')
	const options = { controls: ['a', 'b'], initial: { a: 1, b: 2 } }
	const { prepared, optimized } = inspect(flat, options)
	for (const { process, state } of [prepared, optimized]) {
		assert.deepEqual(process.inputs, flat.inputs)
		assert.deepEqual(state, flat.inputs.slice(2))
	}
	const p = loadProcessor(compileGraph(flat, 'js', options), 48000)
	assert.deepEqual(renderBlock(p, [[1, 2], [3, 4]])[0], Float32Array.of(6, 8))
	const { product } = JSON.parse(compileGraph(flat, 'tibia', options).at(-1).str)
	assert.equal(product.buses[0].channels, 'stereo')
	assert.deepEqual(product.parameters.map(p => p.id), ['a', 'b'])
})

test('inspection splits output types in signal order without changing the flat graph', () => {
	const source = `int n, bool b = choose(x) {
		n, b = if (x > 0.0) {
			n = int(x)
			b = true
		} else {
			n = -1
			b = false
		}
	}`
	const program = roundTrip(buildGraph(source))
	const flat = roundTrip(flatten(program, 'choose'))
	for (const graph of [...program.definitions, flat]) {
		for (const node of graph.nodes) {
			assert.equal(node.types.length, node.outputs.length)
			assert.ok(!('type' in node))
		}
	}
	const branch = flat.nodes.find(n => n.op === 'IF_THEN_ELSE')
	assert.deepEqual(branch.types, ['int', 'bool'])
	const saved = structuredClone(flat)
	const { prepared, optimized } = roundTrip(inspect(flat))
	for (const { process } of [prepared, optimized]) {
		const merges = process.nodes.filter(n => n.op === 'IF_THEN_ELSE')
		assert.deepEqual(merges.map(n => n.type), branch.types)
		assert.ok(process.nodes.every(n => !('types' in n)))
	}
	assert.deepEqual(flat, saved)
})

test('pruning a middle if output preserves signal IDs and independent rates', () => {
	const source = `a, b = choose(x, g) {
		a, unused, b = if (g > 0.0) {
			a = g; unused = 1.0; b = x;
		} else {
			a = -g; unused = 2.0; b = -x;
		}
		_ = unused;
	}`
	const flat = flatten(buildGraph(source), 'choose')
	const branch = flat.nodes.find(n => n.op === 'IF_THEN_ELSE')
	const [a, unused, b] = branch.outputs
	const { prepared, optimized } = roundTrip(inspect(flat, { controls: ['g'] }))
	for (const { process } of [prepared, optimized]) {
		const merges = process.nodes.filter(n => n.op === 'IF_THEN_ELSE')
		assert.deepEqual(merges.map(n => n.outputs), [[a], [b]])
		assert.ok(merges.every(n => n.inputs.length === 3 && n.inputs[0] === branch.inputs[0]))
		assert.equal(process.rates[a], 'control')
		assert.equal(process.rates[b], 'audio')
		assert.ok(!process.nodes.some(n => n.inputs.includes(unused)))
		const result = process.nodes.find(n => n.outputs.includes(process.outputs[1]))
		assert.deepEqual(result.inputs, [b])
	}
	assert.deepEqual(branch.outputs, [a, unused, b])
})

test('positive and negative zero stay distinct in serialized initializers', () => {
	const source = 'a, b = gain(x, g, h) { a = x * g; b = x * h; }'
	const flat = flatten(buildGraph(source), 'gain')
	const options = { controls: ['g', 'h'], initial: { g: 0, h: -0 } }
	roundTrip(inspect(flat, options))
	const files = compileGraph(flat, 'js', options)
	assert.match(files[0].str, /id="h"[^>]*value="0"/)
	const processor = loadProcessor(files, 48000)
	const [a, b] = renderBlock(processor, [[1]], 2)
	assert.equal(a[0], 0)
	assert.equal(b[0], -0)
})

test('changing the sign of a zero control updates cached coefficients', () => {
	const source = 'y = phase(x, g) { y = x * atan2(g, -1.0); }'
	const files = compile(source, 'phase', 'js', { controls: ['g'] })
	const p = loadProcessor(files, 48000)
	for (const g of [0, -0, 0]) {
		p.instance.g = g
		const [y] = renderBlock(p, [[1]])
		assert.equal(y[0], Math.fround(Math.atan2(g, -1)))
	}
})

test('a signal can read fs on reset and an audio input during processing', () => {
	const source = 'y = previous(x) { s = x; @s = fs; y = delay1(s); }'
	const flat = roundTrip(flatten(buildGraph(source), 'previous'))
	const variable = flat.nodes.find(n => n.name === 's')
	assert.equal(variable.initial, 0)
	const signal = variable.outputs[0]
	const { prepared, optimized } = inspect(flat)
	assert.equal(prepared.init.rates[signal], 'sampleRate')
	assert.equal(prepared.process.rates[signal], 'audio')
	assert.equal(optimized.init.rates[signal], 'sampleRate')
	assert.equal(optimized.process.rates[flat.inputs[0]], 'audio')
	const processor = loadProcessor(compileGraph(flat, 'js'), 48000)
	const [out] = renderBlock(processor, [Float32Array.of(3, 5)])
	assert.deepEqual(out, Float32Array.of(48000, 3))
})

test('branch guards, feedback and initializers survive serialization', () => {
	const source = `y = count(x) {
		y = if (x > 0.0) { y = delay1(y) + 1.0; @y = 5.0; } else { y = 0.0; }
	}`
	const flat = roundTrip(flatten(roundTrip(buildGraph(source)), 'count'))
	const branch = flat.nodes.find(n => n.op === 'IF_THEN_ELSE')
	const delay = flat.nodes.find(n => n.op === 'DELAY1_EXPR')
	assert.deepEqual(delay.guards, [[branch.inputs[0], 0]])
	const { optimized } = roundTrip(inspect(flat))
	assert.deepEqual(optimized.state, delay.outputs)
	assert.equal(optimized.init.outputs.length, 1)

	const processor = loadProcessor(compileGraph(flat, 'js'), 48000)
	const [out] = renderBlock(processor, [Float32Array.of(1, 0, 1, 1)])
	assert.deepEqual(out, Float32Array.of(6, 0, 7, 8))
})

test('each instance shares its own reset call with its initializer', () => {
	const source = `y = voice(x) { s = seed(); y = x + s + delay1(s); }
		a, b = duo(x) { a = voice(x); b = voice(x); }`
	const program = buildGraph(source, { bindings: { seed: 'seed' } })
	const flat = roundTrip(flatten(program, 'duo'))
	let calls = 0
	const processor = loadProcessor(compileGraph(flat, 'js'), 48000, { seed: () => ++calls })
	const [a, b] = renderBlock(processor, [Float32Array.of(0, 0)], 2)
	assert.equal(calls, 2)
	assert.deepEqual(a, Float32Array.of(2, 2))
	assert.deepEqual(b, Float32Array.of(4, 4))
})

test('inspection shares the cutoff across three filters and keeps their state separate', () => {
	const filename = path.join(__dirname, '../examples/wdf/rc_lowpass.crm')
	const program = buildGraph(fs.readFileSync(filename, 'utf8'), { filename })
	const flat = flatten(program, 'rc_lowpass3')
	const saved = roundTrip(flat)
	const options = { controls: ['cutoff'] }
	const { prepared, optimized } = roundTrip(inspect(flat, options))
	const cutoff = flat.nodes.filter(n => n.name === 'fc').map(n => n.id)
	const delays = flat.nodes.filter(n => n.op === 'DELAY1_EXPR').map(n => n.outputs[0])
	const frequencies = graph => graph.nodes.filter(n => cutoff.includes(n.id))
	assert.equal(frequencies(prepared.process).length, 3)
	assert.equal(frequencies(optimized.process).length, 1)
	const fc = frequencies(optimized.process)[0]
	assert.equal(optimized.process.rates[fc.outputs[0]], 'control')
	assert.deepEqual(optimized.process.controls[fc.id], ['cutoff'])
	assert.equal(delays.length, 3)
	for (const signal of delays)
		assert.ok(optimized.state.includes(signal))
	for (const phase of ['process', 'init']) {
		const graph = optimized[phase]
		const live = new Set(graph.schedule)
		const ids = prepared[phase].nodes.map(n => n.id).filter(id => live.has(id))
		assert.deepEqual(graph.nodes.map(n => n.id), ids)
		assert.equal(ids.length, graph.schedule.length)
		assert.deepEqual(new Set(Object.keys(graph.rates).map(Number)), new Set(graph.nodes.flatMap(n => n.outputs)))
	}
	const audio = inspect(flat).optimized.process
	assert.equal(audio.rates[frequencies(audio)[0].outputs[0]], 'audio')
	compileGraph(flat, 'cpp', options)
	assert.deepEqual(flat, saved)
})

test('the browser can flatten a Node graph and return it for compilation', async () => {
	const context = vm.createContext({}, { codeGeneration: { strings: false } })
	vm.runInContext(await bundle(), context)
	const source = 'include <control.crm>\ny = smooth(x, t) { y = one_pole(x, t); }'
	const options = { controls: ['t'], initial: { t: 0.1 } }
	const program = buildGraph(source)
	const browser = context.zampogna
	assert.deepEqual(structuredClone(browser.buildGraph(source)), program)
	const flat = structuredClone(browser.flatten(program, 'smooth'))
	assert.deepEqual(structuredClone(browser.inspect(flat, options)), inspect(flat, options))
	assert.deepEqual(compileGraph(flat, 'C', options), compile(source, 'smooth', 'C', options))
})
