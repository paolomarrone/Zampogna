const test = require('node:test')
const assert = require('node:assert/strict')
const { buildGraph, flatten, inspect, compileGraph } = require('../src/zampogna')
const { loadProcessor, renderBlock } = require('./processor')

function graph(source, bindings) {
	return flatten(buildGraph(source, { bindings }), 'example')
}

function processor(flat, optimizations, externals) {
	return loadProcessor(compileGraph(flat, 'js', { optimizations }), 48000, externals)
}

test('independent outputs can run in opposite orders without copying the chain', () => {
	const conditions = Array.from({ length: 8 }, (_, i) => 'c' + i)
	const steps = conditions.map((c, i) => {
		const a = i ? 'a' + (i - 1) : 'x'
		const b = i + 1 < conditions.length ? 'b' + (i + 1) : 't'
		return `a${i}, b${i} = if (${c}) {
			a${i} = ${a} + 1
			b${i} = ${b} + 2
		} else {
			a${i} = ${a} - 1
			b${i} = ${b} - 2
		}`
	})
	const flat = graph(`y = example(x, ${conditions.join(', ')}) {
		${steps.join('\n')}
		t = 2 * a7
		y = b0
	}`)
	const { prepared } = inspect(flat)
	assert.equal(prepared.process.nodes.filter(n => n.op === 'IF_THEN_ELSE').length, 16)
	const inputs = Array.from({ length: 256 }, (_, i) => i)
	const switches = conditions.map((_, i) => inputs.map(m => (m >> i) & 1))
	const expected = Float32Array.from(inputs, x => 2 * x + 4 * switches.reduce((v, c) => v + (c[x] ? 1 : -1), 0))
	for (const opt of [false, true]) {
		const [y] = renderBlock(processor(flat, opt), [inputs, ...switches])
		assert.deepEqual(y, expected)
		const c = compileGraph(flat, 'C', { optimizations: opt })[1].str
		assert.ok(c.match(/\bif \(/g).length <= 16)
	}
})

test('two merges can reverse their dependency on the same condition', () => {
	for (const condition of ['g', 'c > 0', 'c > -1', 'c * 2 > 0', 'abs(c + 1) > 0']) {
		const flat = graph(`a, b = example(c, x) {
			g = ${condition === 'g' ? 'c > 0' : condition}
			a = if (g) { a = x; } else { a = t; }
			b = if (${condition}) { b = s; } else { b = x; }
			s = 2 * a
			t = 3 * b
		}`)
		for (const opt of [false, true]) {
			const [a, b] = renderBlock(processor(flat, opt), [[-1, 1, -1, 1], [1, 2, 3, 4]], 2)
			assert.deepEqual(a, Float32Array.of(3, 2, 9, 4))
			assert.deepEqual(b, Float32Array.of(1, 4, 3, 8))
			const c = compileGraph(flat, 'C', { optimizations: opt })[1].str
			assert.match(c, /float \*a_out_, float \*b_out_/)
			assert.equal(c.match(/\bif \(/g).length, 1)
		}
	}
})

test('separate delay states cannot break an instantaneous cycle', () => {
	const flat = graph(`a, b = example(c, x) {
		p = c
		q = c
		@p = 0
		@q = 1
		a = if (delay1(p)) { a = x; } else { a = b; }
		b = if (delay1(q)) { b = a; } else { b = x; }
	}`)
	assert.throws(() => inspect(flat), /loop in scheduling/)
})

test('folding a specialized cycle preserves the output ports', () => {
	const flat = graph(`a, b = example(x) {
		g = 1
		a = if (g) { a = x; } else { a = t; }
		b = if (g) { b = s; } else { b = x; }
		s = 2 * a
		t = 3 * b
	}`)
	const { process } = inspect(flat).optimized
	assert.deepEqual(process.outputs, flat.outputs)
	assert.ok(!process.nodes.some(n => n.op === 'IF_THEN_ELSE'))
	const [header] = compileGraph(flat, 'C')
	assert.match(header.str, /float \*a_out_, float \*b_out_/)
	const [a, b] = renderBlock(processor(flat, true), [[2, -3]], 2)
	assert.deepEqual(a, Float32Array.of(2, -3))
	assert.deepEqual(b, Float32Array.of(4, -6))
})

test('a cycle in a single reachable arm is still an error', () => {
	const flat = graph(`y = example(x) {
		y = if (x > 0) { y = t; } else { y = x; }
		t = y + 1
	}`)
	assert.throws(() => inspect(flat), /loop in scheduling/)
})

test('a repeated guard in an initializer still chooses a single reset call', () => {
	const flat = graph(`y = example(g) {
		y = if (g) {
			s = if (g) { s = first(); } else { s = second(); }
			t = delay1(t) + 1
			@t = s
			y = t
		} else { y = 0; }
	}`, { first: 'first', second: 'second' })
	for (const opt of [false, true]) {
		const calls = []
		const p = processor(flat, opt, { first: () => calls.push(1), second: () => calls.push(2) })
		assert.deepEqual(renderBlock(p, [[0, 1, 1]])[0], Float32Array.of(0, 2, 3))
		assert.deepEqual(calls, [2])
	}
})

test('a guarded coefficient follows both its input and its selector', () => {
	const flat = graph(`y = example(x, g, on) {
		y = if (on > 0) { y = x * scale(g); } else { y = x; }
	}`, { scale: 'scale' })
	const files = compileGraph(flat, 'js', { controls: ['g', 'on'] })
	const calls = []
	const p = loadProcessor(files, 48000, { scale: g => { calls.push(g); return g + 1 } })
	function run(on, g) {
		Object.assign(p.instance, { on, g })
		return renderBlock(p, [[1, 2]])[0]
	}
	assert.deepEqual(run(0, 1), Float32Array.of(1, 2))
	assert.deepEqual(run(0, 2), Float32Array.of(1, 2))
	assert.deepEqual(run(1, 2), Float32Array.of(3, 6))
	assert.deepEqual(run(1, 2), Float32Array.of(3, 6))
	assert.deepEqual(run(0, 3), Float32Array.of(1, 2))
	assert.deepEqual(run(1, 3), Float32Array.of(4, 8))
	assert.deepEqual(calls, [2, 3])
})
