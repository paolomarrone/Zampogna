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
			a${i} = ${a} + 1.0
			b${i} = ${b} + 2.0
		} else {
			a${i} = ${a} - 1.0
			b${i} = ${b} - 2.0
		}`
	})
	const flat = graph(`y = example(x, ${conditions.map(c => 'bool ' + c).join(', ')}) {
		${steps.join('\n')}
		t = 2.0 * a7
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
	for (const condition of ['g', 'c > 0.0', 'c > -1.0', 'c * 2.0 > 0.0', 'abs(c + 1.0) > 0.0']) {
		const flat = graph(`a, b = example(c, x) {
			bool g = ${condition === 'g' ? 'c > 0.0' : condition}
			a = if (g) { a = x; } else { a = t; }
			b = if (${condition}) { b = s; } else { b = x; }
			s = 2.0 * a
			t = 3.0 * b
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

test('the arithmetic choice stays inside the branch that needs it', () => {
	const first = 'a = if (g) { a = x; } else { a = t; }'
	const second = 'b = if (g) { b = a + 2.0; } else { b = x; }'
	const step = 't = if (c) { t = b + 1.0; } else { t = b - 1.0; }'
	for (const lines of [[second, first, step], [first, step, second]]) {
		const flat = graph(`a, b = example(x, bool g, bool c) {\n${lines.join('\n')}\n}`)
		const [a, b] = renderBlock(processor(flat, true), [[1, 2, 3, 4], [1, 0, 0, 1], [1, 0, 1, 0]], 2)
		assert.deepEqual(a, Float32Array.of(1, 1, 4, 4))
		assert.deepEqual(b, Float32Array.of(3, 2, 3, 6))
		const c = compileGraph(flat, 'C')[1].str
		assert.equal(c.match(/\bif \(/g).length, 2)
	}
})

test('opposite guards update a local delay only in its active arm', () => {
	const flat = graph(`a, b = example(x, bool g) {
		a = if (g) { a = x; } else { a = b + 3.0; }
		b = if (!g) { b = x; } else {
			next = a + 2.0
			@next = 0.0
			b = next + delay1(next)
		}
	}`)
	for (const opt of [false, true]) {
		const [a, b] = renderBlock(processor(flat, opt), [[10, 20, 30, 40], [-1, 0, 2, 1]], 2)
		assert.deepEqual(a, Float32Array.of(10, 23, 30, 40))
		assert.deepEqual(b, Float32Array.of(12, 20, 44, 74))
	}
})

test('double negation preserves the branch choice and yields zero or one', () => {
	const flat = graph(`a, b, bool flag = example(x, bool g) {
		bool off = !g
		flag = !off
		a = if (g) { a = x; } else { a = b + 3.0; }
		b = if (flag) { b = a + 2.0; } else { b = x; }
	}`)
	for (const opt of [false, true]) {
		const [a, b, flag] = renderBlock(processor(flat, opt), [[1, 2, 3], [0, -1, 2]], 3)
		assert.deepEqual(a, Float32Array.of(4, 2, 3))
		assert.deepEqual(b, Float32Array.of(1, 4, 5))
		assert.deepEqual(flag, Float32Array.of(0, 1, 1))
	}
})

test('inverting the test alone can introduce a real loop', () => {
	const flat = graph(`a, b = example(x, bool g) {
		a = if (g) { a = x; } else { a = b + 3.0; }
		b = if (!g) { b = a + 2.0; } else { b = x; }
	}`)
	assert.throws(() => inspect(flat), /loop in scheduling/)
})

test('separate delay states cannot break an instantaneous cycle', () => {
	const flat = graph(`a, b = example(c, x) {
		p = c
		q = c
		@p = 0.0
		@q = 1.0
		a = if (bool(delay1(p))) { a = x; } else { a = b; }
		b = if (bool(delay1(q))) { b = a; } else { b = x; }
	}`)
	assert.throws(() => inspect(flat), /loop in scheduling/)
})

test('folding a specialized cycle preserves the output ports', () => {
	const flat = graph(`a, b = example(x) {
		bool g = true
		a = if (g) { a = x; } else { a = t; }
		b = if (g) { b = s; } else { b = x; }
		s = 2.0 * a
		t = 3.0 * b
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
		y = if (x > 0.0) { y = t; } else { y = x; }
		t = y + 1.0
	}`)
	assert.throws(() => inspect(flat), /loop in scheduling/)
})

test('a computation moved into a branch waits for its selector', () => {
	const flat = graph(`y = example(x) {
		t = f(x)
		y = if (g) { y = t + t; } else { y = 0.0; }
		bool g = x + delay1(x) > 0.0
	}`, { f: 'f' })
	const { process } = inspect(flat).optimized
	const call = process.nodes.find(n => n.name === 'f')
	const selector = process.nodes.find(n => n.name === 'g')
	assert.deepEqual(call.guards, [[selector.outputs[0], 0]])
	assert.ok(process.schedule.indexOf(selector.id) < process.schedule.indexOf(call.id))

	const calls = []
	const p = processor(flat, true, { f: x => { calls.push(x); return x } })
	const [y] = renderBlock(p, [[-2, 1, 3, -1, -2]])
	assert.deepEqual(y, Float32Array.of(0, 0, 6, -2, 0))
	assert.deepEqual(calls, [3, -1])
})

test('sinking a filter also moves the choice of its previous sample', () => {
	const flat = graph(`y = example(x, bool bypass) {
		bool g = delay1(bypass)
		n = delay1(m)
		r = delay1(q)
		@m = 0.0
		@q = 0.0
		u = if (g) { u = n; } else { u = r; }
		v = lp1(x, u)
		q = if (bypass) { q = r; } else { q = v; }
		m = if (bypass) { m = x; } else { m = n; }
		y = if (bypass) { y = x; } else { y = v; }
	}`, { lp1: 'lp1' })
	const x = Array.from({ length: 8 }, (_, i) => i + 1)
	for (const opt of [false, ['sink'], { sink: false }, true]) {
		let calls = 0
		const p = processor(flat, opt, { lp1: (x, prev) => { calls++; return (x + 3 * prev) / 4 } })
		for (let mask = 0; mask < 256; mask++) {
			p.instance.reset()
			const bypass = x.map((_, i) => (mask >> i) & 1)
			let prev = 0
			const expected = Float32Array.from(x, (v, i) => prev = bypass[i] ? v : (v + 3 * prev) / 4)
			assert.deepEqual(renderBlock(p, [x, bypass])[0], expected)
		}
		const enabled = opt === true || Array.isArray(opt)
		assert.equal(calls, enabled ? 1024 : 2048)
		const { process } = inspect(flat, { optimizations: opt }).optimized
		const previous = process.nodes.find(n => n.op === 'IF_THEN_ELSE' && n.inputs[0] !== flat.inputs[1])
		assert.deepEqual(previous.guards || [], enabled ? [[flat.inputs[1], 1]] : [])
	}
})

test('a value used to update an unconditional delay stays outside the branch', () => {
	const flat = graph(`y = example(x, bool g) {
		t = x * x
		previous = delay1(t)
		y = if (g) { y = t; } else { y = previous; }
	}`)
	const [y] = renderBlock(processor(flat, true), [[2, 3, 4, 5], [1, 0, 0, 1]])
	assert.deepEqual(y, Float32Array.of(4, 4, 9, 25))
})

test('sinking preserves the update conditions of nested counters', () => {
	const flat = graph(`y = example(bool a, bool b) {
		y = if (a) {
			p = delay1(p) + 1.0
			@p = 0.0
			y = if (b) {
				q = delay1(q) + 1.0
				@q = 0.0
				y = 100.0 * p + q
			} else { y = 0.0; }
		} else { y = -1.0; }
	}`)
	for (const opt of [false, true]) {
		const p = processor(flat, opt)
		const [y] = renderBlock(p, [[1, 1, 1, 0, 1], [0, 0, 1, 1, 1]])
		assert.deepEqual(y, Float32Array.of(0, 0, 301, -1, 402))
	}
})

test('a repeated guard in an initializer still chooses a single reset call', () => {
	const flat = graph(`y = example(bool g) {
		y = if (g) {
			s = if (g) { s = first(); } else { s = second(); }
			t = delay1(t) + 1.0
			@t = s
			y = t
		} else { y = 0.0; }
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
		y = if (on > 0.0) { y = x * scale(g); } else { y = x; }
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
