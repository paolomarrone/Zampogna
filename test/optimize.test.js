const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { buildGraph, flatten, inspect, compileGraph } = require('../src/zampogna')
const { loadProcessor, renderBlock } = require('./processor')

function graph(source, bindings) {
	return flatten(buildGraph(source, { bindings }), 'example')
}

function count(graph, op) {
	return graph.nodes.filter(n => n.op === op).length
}

test('each graph optimization can run alone or be disabled', () => {
	for (const [name, expr, op, before, after] of [
		['foldConstants', 'x + (2.0 * 3.0)', 'TIMES_EXPR', 1, 0],
		['simplifyAlgebra', '-(-x)', 'UMINUS_EXPR', 2, 0],
		['simplifyAlgebra', '(1.0 * x) * 1.0', 'TIMES_EXPR', 2, 0],
		['copyPropagation', 't; t = x', 'VAR', 3, 2],
		['constantBranches', 'if (false) { y = 2.0; } else { y = x; }', 'IF_THEN_ELSE', 1, 0],
		['cse', '(x + 1.0) * (x + 1.0)', 'PLUS_EXPR', 2, 1]
	]) {
		const flat = graph('y = example(x) { y = ' + expr + '; }')
		const saved = structuredClone(flat)
		const run = optimizations => inspect(flat, { optimizations }).optimized.process
		assert.equal(count(run(false), op), before, name)
		assert.equal(count(run({ [name]: false }), op), before, name)
		assert.equal(count(run([name]), op), after, name)
		assert.equal(count(run(), op), after, name)
		assert.deepEqual(flat, saved)
	}
})

test('constant diagnostics do not enable folding for other passes', () => {
	const flat = graph(`y = example(x) {
		y = if (1 < 2) { y = x * (0.5 + 0.5); } else { y = 0.0; }
	}`)
	const { process } = inspect(flat, { optimizations: { foldConstants: false } }).optimized
	assert.equal(count(process, 'IF_THEN_ELSE'), 1)
	assert.equal(count(process, 'TIMES_EXPR'), 1)
	assert.equal(count(process, 'PLUS_EXPR'), 1)
})

test('constant diagnostics follow the selected branch even without branch elimination', () => {
	const flat = graph(`int y = example(int x) {
		int d = if (2 > 3) { d = 1; } else { d = 2 - 2; }
		y = x / d
	}`)
	for (const optimizations of [false, ['foldConstants'], ['constantBranches'], true])
		assert.throws(() => inspect(flat, { optimizations }), /division by zero/)
})

test('a shared negation survives when only one use cancels it', () => {
	const flat = graph('a, b = example(x) { t = -x; a = t; b = -t; }')
	const options = { optimizations: ['simplifyAlgebra'] }
	const { prepared, optimized } = inspect(flat, options)
	assert.equal(count(prepared.process, 'UMINUS_EXPR'), 2)
	assert.equal(count(optimized.process, 'UMINUS_EXPR'), 1)
	const p = loadProcessor(compileGraph(flat, 'js', options), 48000)
	const [a, b] = renderBlock(p, [[3, -0]], 2)
	assert.deepEqual(a, Float32Array.of(-3, 0))
	assert.deepEqual(b, Float32Array.of(3, -0))
})

test('a repeated inner test cannot share a local across opposite outer arms', () => {
	const flat = graph(`y = example(x, bool a, bool b) {
		y = if (a) {
			y = if (b) { y = abs(x) + abs(x); } else { y = 0.0; }
		} else {
			y = if (b) { y = abs(x) + 1.0; } else { y = 1.0; }
		}
	}`)
	const { process } = inspect(flat).optimized
	assert.equal(count(process, 'EXTERNAL_FUNC_CALL'), 2)
	const p = loadProcessor(compileGraph(flat, 'js'), 48000)
	const [y] = renderBlock(p, [[-2, -3, -4, -5], [1, 0, 1, 0], [1, 1, 0, 0]])
	assert.deepEqual(y, Float32Array.of(4, 4, 0, 1))
})

test('folding preserves float rounding, signed zero and non-finite arithmetic', () => {
	const flat = graph(`a, b, c, d, e, f = example(x) {
		a = (16777216.0 + 1.0) - 16777216.0
		b = 1.0 / 0.0
		c = -0.0
		d = x + 0.0
		e = 0.0 * x
		f = float(!(!bool(x)))
	}`)
	const { process } = inspect(flat).optimized
	assert.equal(count(process, 'MINUS_EXPR'), 1)
	assert.equal(count(process, 'DIV_EXPR'), 1)
	assert.equal(count(process, 'TIMES_EXPR'), 1)
	assert.deepEqual(JSON.parse(JSON.stringify(process)), process)
	const p = loadProcessor(compileGraph(flat, 'js'), 48000)
	const [a, b, c, d, e, f] = renderBlock(p, [[-0, Infinity, 2]], 6)
	assert.equal(a[0], 1)
	assert.equal(b[0], Infinity)
	assert.equal(c[0], -0)
	assert.equal(d[0], 0)
	assert.ok(Number.isNaN(e[1]))
	assert.equal(f[2], 1)
})

test('a folded midpoint rounds to float before it is printed', () => {
	const flat = graph('bool y = example(x) { y = x == (1.0 + 1.0 / 16777216.0); }')
	for (const target of ['C', 'cpp', 'd']) {
		const code = compileGraph(flat, target).at(-1).str
		assert.match(code, /x\[i\] == 1\.0f/)
	}
	const p = loadProcessor(compileGraph(flat, 'js'), 48000)
	assert.equal(renderBlock(p, [[1]])[0][0], 0)
})

test('external functions receive numeric predicates with or without optimization', () => {
	const flat = graph(`y = example(x) {
		y = check(float(1.0 > 0.0)) + check(float(x > 0.0) * 1.0) + check(float(!bool(x)))
	}`, { check: 'check' })
	function check(x) {
		assert.equal(typeof x, 'number')
		return x
	}
	for (const optimizations of [false, true]) {
		const p = loadProcessor(compileGraph(flat, 'js', { optimizations }), 48000, { check })
		assert.deepEqual(renderBlock(p, [[-2, 0, 3]])[0], Float32Array.of(1, 2, 2))
	}
})

test('a dead arm cannot consume the next reset value', () => {
	const flat = graph(`a, b = example(x) {
		a = if (false) { a = seed(); } else { a = x; }
		b = seed()
	}`, { seed: 'seed' })
	for (const optimizations of [false, ['constantBranches'], true]) {
		let calls = 0
		const p = loadProcessor(compileGraph(flat, 'js', { optimizations }), 48000, { seed: () => ++calls })
		const [a, b] = renderBlock(p, [[4, 5]], 2)
		assert.deepEqual(a, Float32Array.of(4, 5))
		assert.deepEqual(b, Float32Array.of(1, 1))
		assert.equal(calls, 1)
	}
})

test('constant branches preserve inputs, outer guards and rates for each result', () => {
	const flat = graph(`a, b = example(x, unused, gain) {
		a, b = if (2.0 > 1.0) {
			a = gain
			b = if (x > 0.0) { b = sin(x); } else { b = 0.0; }
		} else {
			a = unused
			b = cos(x)
		}
	}`)
	const options = { controls: ['gain'], initial: { gain: 5 } }
	const { prepared, optimized } = inspect(flat, options)
	const g = optimized.process
	assert.deepEqual(g.inputs, prepared.process.inputs)
	assert.equal(prepared.process.rates[g.outputs[0]], 'audio')
	assert.equal(g.rates[g.outputs[0]], 'control')
	assert.equal(g.rates[g.outputs[1]], 'audio')
	assert.equal(count(g, 'IF_THEN_ELSE'), 1)
	assert.ok(!g.nodes.some(n => n.name === 'cos'))
	const branch = g.nodes.find(n => n.op === 'IF_THEN_ELSE')
	assert.deepEqual(g.nodes.find(n => n.name === 'sin').guards, [[branch.inputs[0], 0]])
	const p = loadProcessor(compileGraph(flat, 'js', options), 48000)
	const [a, b] = renderBlock(p, [[-1, 1], [3, 4]], 2)
	assert.deepEqual(a, Float32Array.of(5, 5))
	assert.deepEqual(b, Float32Array.of(0, Math.sin(1)))
})

test('constant selection keeps delay reset and independent state in inactive arms', () => {
	const flat = graph(`y = example(x) {
		y = if (true) {
			s = x
			@s = seed()
			y = delay1(s)
		} else {
			t = x
			@t = seed()
			y = delay1(t)
		}
	}`, { seed: 'seed' })
	const { optimized } = inspect(flat)
	assert.equal(count(optimized.process, 'IF_THEN_ELSE'), 0)
	assert.equal(optimized.state.length, 2)
	let calls = 0
	const p = loadProcessor(compileGraph(flat, 'js'), 48000, { seed: () => ++calls })
	for (const first of [1, 3]) {
		p.instance.reset()
		assert.deepEqual(renderBlock(p, [[7, 8]])[0], Float32Array.of(first, 7))
		assert.equal(calls, first + 1)
	}
})

test('rewritten expressions share work without evaluating target bindings at compile time', () => {
	const flat = graph('y = example(x) { y = sin(2.0 + 3.0) * x + sin(5.0); }')
	const options = { bindings: { sin: 'custom' } }
	assert.equal(count(inspect(flat).optimized.process, 'EXTERNAL_FUNC_CALL'), 1)
	let calls = 0
	const p = loadProcessor(compileGraph(flat, 'js', options), 48000, { custom: a => { calls++; return a } })
	assert.deepEqual(renderBlock(p, [[1, 2]])[0], Float32Array.of(10, 15))
	assert.equal(calls, 1)
})

test('invalid names and switches are rejected', () => {
	const flat = graph('y = example(x) { y = x; }')
	assert.throws(() => inspect(flat, { optimizations: ['typo'] }), /Unknown optimization: typo/)
	assert.throws(() => inspect(flat, { optimizations: { cse: 'off' } }), /boolean.*cse/)
})

test('CLI and API select the same passes', t => {
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'zampogna-'))
	t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
	const source = 'y = example(x) { y = -(-x) + (2.0 + 3.0); }'
	const flat = graph(source)
	fs.writeFileSync(path.join(cwd, 'example.crm'), source)
	const cli = require.resolve('../src/zampogna-cli')
	for (const [list, optimizations] of [
		['none', false],
		['simplifyAlgebra', ['simplifyAlgebra']],
		['foldConstants,copyPropagation', ['foldConstants', 'copyPropagation']],
		['all', true]
	]) {
		execFileSync(process.execPath, [cli, '-i', 'example', '-t', 'C', '-O', list, 'example.crm'], { cwd })
		const code = fs.readFileSync(path.join(cwd, 'build/C/example.c'), 'utf8')
		assert.equal(code, compileGraph(flat, 'C', { optimizations })[1].str)
	}
})
