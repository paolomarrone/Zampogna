const test = require('node:test')
const assert = require('node:assert/strict')
const { buildGraph, flatten, inspect, compileGraph } = require('../src/zampogna')
const { loadProcessor, renderBlock } = require('./processor')

test('a branch can be scheduled before its test and emitted after it', () => {
	const source = `y = probe(x) {
		y = if (x * 2 + 1 > 0) { y = f(x) + f(x); } else { y = 0; }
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
	const source = `y = probe(x, a, b) {
		t = if (!(!b)) { t = a - x; } else { t = a + a; }
		y = if (x > 0) {
			y = if (a > 0) { y = delay1(t); } else { y = 0; }
		} else { y = 0; }
	}`
	const flat = flatten(buildGraph(source), 'probe')
	const samples = [[2, -3, 4, 5, 6], [1, 1, 0, 1, 1], [1, 0, 1, 0, 1]]
	for (const optimizations of [false, true]) {
		const p = loadProcessor(compileGraph(flat, 'js', { optimizations }), 48000)
		assert.deepEqual(renderBlock(p, samples)[0], Float32Array.of(0, 0, 0, -1, 2))
	}
})
