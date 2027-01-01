const test = require('node:test')
const assert = require('node:assert/strict')
const { buildGraph, flatten, inspect, compileGraph } = require('../src/zampogna')
const { loadProcessor, renderBlock } = require('./processor')

function traceCalls(source, options) {
	const flat = flatten(buildGraph(source, { bindings: { f: 'f' } }), 'probe')
	const files = compileGraph(flat, 'js', options)
	const calls = []
	const processor = loadProcessor(files, 48000, { f: x => { calls.push(x); return x } })
	return { processor, calls }
}

test('a branch can be scheduled before its test and emitted after it', () => {
	const source = `y = probe(x) {
		y = if (x * 2.0 + 1.0 > 0.0) { y = f(x) + f(x); } else { y = 0.0; }
	}`
	const flat = flatten(buildGraph(source, { bindings: { f: 'f' } }), 'probe')
	for (const optimizations of [false, true]) {
		const { prepared, optimized } = inspect(flat, { optimizations })
		function testFirst({ nodes, schedule }) {
			const call = nodes.find(n => n.name === 'f')
			const condition = nodes.find(n => n.op === 'GREATER_EXPR')
			return schedule.indexOf(condition.id) < schedule.indexOf(call.id)
		}
		assert.equal(testFirst(prepared.process), false)
		assert.equal(testFirst(optimized.process), true)
		const files = compileGraph(flat, 'js', { optimizations })
		const p = loadProcessor(files, 48000, { f: x => { assert.ok(x > -0.5); return x } })
		assert.deepEqual(renderBlock(p, [[-3, 2, -1]])[0], Float32Array.of(0, 4, 0))
	}
})

test('a nested delay captures the selected value only on active samples', () => {
	const source = `y = probe(x, a, bool b) {
		t = if (!(!b)) { t = a - x; } else { t = a + a; }
		y = if (x > 0.0) {
			y = if (a > 0.0) { y = delay1(t); } else { y = 0.0; }
		} else { y = 0.0; }
	}`
	const flat = flatten(buildGraph(source), 'probe')
	const samples = [[2, -3, 4, 5, 6], [1, 1, 0, 1, 1], [1, 0, 1, 0, 1]]
	for (const optimizations of [false, true]) {
		const p = loadProcessor(compileGraph(flat, 'js', { optimizations }), 48000)
		assert.deepEqual(renderBlock(p, samples)[0], Float32Array.of(0, 0, 0, -1, 2))
	}
})

test('opposite outer branches can still share an inner condition', () => {
	const source = `y = probe(x, bool a, bool b) {
		t = f(x)
		y = if (a) {
			y = if (b) { y = t + t; } else { y = 1.0; }
		} else {
			y = if (!b) { y = 0.0; } else { y = t + t; }
		}
	}`
	for (const optimizations of [false, true, ['sink']]) {
		const { processor, calls } = traceCalls(source, { optimizations })
		const [y] = renderBlock(processor, [[1, 2, -3, -4], [0, 1, 1, 0], [1, 1, 0, 0]])
		assert.deepEqual(y, Float32Array.of(2, 4, 1, 0))
		assert.deepEqual(calls, optimizations ? [1, 2] : [1, 2, -3, -4])
	}
})

test('a shared computation needs only one copy of a repeated condition', () => {
	const source = `y = probe(x, bool a, bool b) {
		t = f(x)
		y = if (a) {
			y = if (b) { y = t + t; } else { y = 0.0; }
		} else {
			y = if (b) {
				y = if (!b) { y = 0.0; } else { y = t + t; }
			} else { y = 1.0; }
		}
	}`
	const flat = flatten(buildGraph(source, { bindings: { f: 'f' } }), 'probe')
	const { process } = inspect(flat).optimized
	const call = process.nodes.find(n => n.name === 'f')
	assert.deepEqual(call.guards, [[flat.inputs[2], 0]])
})

test('CSE shares a call moved into the same arm as another call', () => {
	const source = `y = probe(x, bool on) {
		t = f(x)
		y = if (on) { y = t + f(x); } else { y = 0.0; }
	}`
	const { processor, calls } = traceCalls(source)
	assert.deepEqual(renderBlock(processor, [[2, 3, 4], [1, 0, 1]])[0], Float32Array.of(4, 0, 8))
	assert.deepEqual(calls, [2, 4])
})

test('switching branches keeps an independent control coefficient cached', () => {
	const source = `y = probe(x, g, bool on) {
		v = f(g)
		y = if (on) { y = x * v; } else { y = x; }
	}`
	const { processor, calls } = traceCalls(source, { controls: ['g', 'on'] })
	processor.instance.g = 2
	for (const on of [0, 1, 0, 1]) {
		processor.instance.on = on
		assert.equal(renderBlock(processor, [[1]])[0][0], 1 + on)
	}
	assert.deepEqual(calls, [2])
})

test('folding the outer test keeps a local above its inner test without sinking', () => {
	const source = `y = probe(x, bool g) {
		y = if (true) {
			t = f(x)
			y = if (g) { y = t + t; } else { y = 0.0; }
		} else { y = 0.0; }
	}`
	const { processor, calls } = traceCalls(source, { optimizations: { sink: false } })
	assert.deepEqual(renderBlock(processor, [[1, 2], [0, 1]])[0], Float32Array.of(0, 4))
	assert.deepEqual(calls, [1, 2])
})

test('a long chain inside an arm does not exhaust the compiler stack', () => {
	const steps = Array.from({ length: 3000 }, (_, i) => `v${i + 1} = v${i} + 1.0;`)
	const source = `y = probe(x, bool g) {
		y = if (g) { v0 = x; ${steps.join(' ')} y = v3000; } else { y = x; }
	}`
	const flat = flatten(buildGraph(source), 'probe')
	const p = loadProcessor(compileGraph(flat, 'js'), 48000)
	assert.deepEqual(renderBlock(p, [[1, 2], [0, 1]])[0], Float32Array.of(1, 3002))
})
