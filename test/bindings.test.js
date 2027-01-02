const test = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const zampogna = require('../src/zampogna')
const { loadProcessor, renderBlock } = require('./processor')

function compile(source, target, options) {
	return zampogna.compile(source, 'filter', target, options)
}

test('standard functions run in an AudioWorklet without injected symbols', () => {
	const unary = ['sin', 'cos', 'tan', 'atan', 'tanh', 'exp', 'log', 'log2', 'log10', 'sqrt', 'abs', 'floor', 'ceil']
	const binary = ['atan2', 'pow', 'min', 'max']
	const calls = unary.map(f => f + '(x)').concat(binary.map(f => f + '(x, 2.0)'))
	const outputs = calls.map((_, i) => 'y' + i)
	const source = outputs.join(', ') + ' = filter(x) {\n' +
		calls.map((expr, i) => outputs[i] + ' = ' + expr).join('\n') + '\n}'
	const processor = loadProcessor(compile(source, 'js'), 48000)
	const input = Float32Array.of(0.25, 1.25, 2.5)
	const result = renderBlock(processor, [input], calls.length)
	for (const [i, name] of [...unary, ...binary].entries())
		assert.deepEqual(result[i], input.map(x => Math[name](x, 2)), name)
})

test('each target emits its own math names and dependencies', () => {
	const source = 'y = filter(x) { y = min(abs(x), pow(x, 2.0)); }'
	for (const [target, file, header, call] of [
		['C', 'filter.c', '#include <math.h>', 'fminf(fabsf(x[i]), powf(x[i], 2.0f))'],
		['cpp', 'filter.cpp', '#include <cmath>', 'std::fmin(std::abs(x[i]), std::pow(x[i], 2.0f))'],
		['d', 'd_processor.d', 'static import std.math;', 'std.math.fmin(std.math.abs(x[i]), std.math.pow(x[i], 2.0f))'],
		['MATLAB', 'filter.m', '', 'min(abs(x(i)), power(x(i), 2))']
	]) {
		const code = compile(source, target).find(f => f.name === file).str
		assert.ok(code.includes(header) && code.includes(call), target)
	}
	assert.deepEqual(compile(source, 'VST2').slice(0, 2), compile(source, 'cpp'))
})

test('math arity is checked even when the target symbol changes', () => {
	assert.throws(() => compile('y = filter(x) { y = tan(); }', 'C'), /tan requires 1 input/)
	assert.throws(() => compile('y = filter(x) { y = pow(x); }', 'js', { bindings: { pow: 'custom' } }), /pow requires 2 inputs/)
	assert.throws(() => compile('y, z = filter(x) { y, z = sin(x); }', 'C'), /one output/)
})

test('Ciaramella blocks take precedence and unused math needs no headers', () => {
	const source = `y = tan(x, b) { y = x + b; }
		y = unused(x) { y = pow(x, 2.0); }
		y = filter(x) { y = tan(x, 3.0); }`
	const [, code] = compile(source, 'C', { bindings: { tan: 'custom' } })
	assert.doesNotMatch(code.str, /math\.h|custom|tanf/)
	assert.match(code.str, /x\[i\] \+ 3\.0f/)
})

test('bindings apply to ordinary and shared reset calls without changing their rates', () => {
	const source = `y = filter(x) {
		s = seed()
		y = shape(x) + s + delay1(s)
	}`
	let calls = 0
	const files = compile(source, 'js', { bindings: { seed: 'custom.next', shape: 'Math.abs' } })
	const processor = loadProcessor(files, 48000, { custom: { next: () => ++calls } })
	assert.deepEqual(renderBlock(processor, [[-2, -3]])[0], Float32Array.of(4, 5))
	processor.instance.reset()
	assert.deepEqual(renderBlock(processor, [[-2]])[0], Float32Array.of(6))
	assert.equal(calls, 2)
})

test('a guarded call runs on first use and stays cached until reset', () => {
	const source = `y = filter(x, bool g) {
		y = if (g) {
			y = if (x > 0.0) { y = 2.0 * seed() + x; } else { y = x; }
		} else { y = 0.0; }
	}`
	let calls = 0
	const files = compile(source, 'js', { controls: ['g'], bindings: { seed: 'seed' } })
	const processor = loadProcessor(files, 48000, { seed: () => ++calls })
	const run = (...x) => renderBlock(processor, [x])[0]
	assert.deepEqual(run(1), Float32Array.of(0))
	processor.instance.g = 1
	assert.deepEqual(run(-1), Float32Array.of(-1))
	assert.equal(calls, 0)
	assert.deepEqual(run(1, 2), Float32Array.of(3, 4))
	assert.deepEqual(run(-1, 3), Float32Array.of(-1, 5))
	processor.instance.reset()
	assert.deepEqual(run(-1), Float32Array.of(-1))
	assert.equal(calls, 1)
	assert.deepEqual(run(1), Float32Array.of(5))
	assert.equal(calls, 2)
})

test('math and binding names cannot be hidden by generated locals', () => {
	const source = 'y = filter(Math) { y = abs(Math); }'
	const processor = loadProcessor(compile(source, 'js'), 48000)
	assert.equal(renderBlock(processor, [[-1]])[0][0], 1)
	const [, code] = compile('y = filter(fast) { y = tan(fast); }', 'C', { bindings: { tan: 'fast' } })
	assert.match(code.str, /fast\(fast_\[i\]\)/)
	assert.doesNotMatch(code.str, /math\.h/)
})

test('a control can share a name with a target function', () => {
	const source = 'y = filter(x, fast) { y = tan(x) + fast + fast * fast; }'
	const options = { controls: ['fast'], bindings: { tan: 'fast' } }
	const run = target => compile(source, target, options)
	for (const target of ['cpp', 'VST2', 'd']) {
		const code = run(target).find(f => f.name.endsWith('.cpp') || f.name.endsWith('.d')).str
		assert.match(code, /fast\(x\[i\]\) \+ fast_/)
		assert.match(code, /getfast\(\)\s*\{\s*return fast_;/)
		assert.match(code, /setfast\(float value\)\s*\{\s*fast_ = value;/)
		assert.match(code, /fast_z1 = fast_;/)
	}
	const [matlab] = run('MATLAB')
	assert.match(matlab.str, /filter\(x, fs, fast_\)/)
	assert.match(matlab.str, /fast\(x\(i\)\) \+ fast_/)
})

test('CLI bindings override selected functions and include each header once', t => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zampogna-'))
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
	const source = 'y = filter(x) { y = tan(x) + cos(x) + shape(x); }'
	fs.writeFileSync(path.join(dir, 'filter.crm'), source)
	const cli = require.resolve('../src/zampogna-cli')
	const run = (...args) => execFileSync(process.execPath, [cli, '-i', 'filter', '-t', 'C', ...args, 'filter.crm'],
		{ cwd: dir, stdio: 'pipe' })
	run('-B', 'tan=bw_tanf,shape=my_shape', '--headers', 'bw_math.h,shaper.h', '-H', 'bw_math.h')
	const code = fs.readFileSync(path.join(dir, 'build/C/filter.c'), 'utf8')
	assert.deepEqual(code.match(/#include <.*>/g), ['#include <math.h>', '#include <bw_math.h>', '#include <shaper.h>'])
	for (const name of ['bw_tanf', 'cosf', 'my_shape'])
		assert.ok(code.includes(name + '(x[i])'))
	assert.throws(() => run('--bindings', 'sin=first,sin=second'), /zampogna: error: duplicate binding/)
	assert.throws(() => run('-B', 'tan'), /zampogna: error: expected key=value pairs for bindings/)
})

test('headers and bindings are independent and reject invalid names', () => {
	const source = 'y = filter(x) { y = tan(x); }'
	const [, cpp] = compile(source, 'cpp', { bindings: { tan: 'fast::tan' } })
	assert.match(cpp.str, /fast::tan\(/)
	assert.doesNotMatch(cpp.str, /cmath/)
	const [, c] = compile(source, 'C', { headers: ['custom.h'] })
	assert.match(c.str, /#include <custom.h>/)
	assert.throws(() => compile(source, 'C', { headers: ['a.h>\n#error bad'] }), /Invalid header/)
	assert.throws(() => compile(source, 'C', { bindings: { tan: 'other(x)' } }), /Invalid function binding/)
	assert.throws(() => compile(source, 'js', { headers: ['custom.h'] }), /C or C\+\+/)
})
