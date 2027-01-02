const test = require('node:test')
const assert = require('node:assert/strict')
const zampogna = require('../src/zampogna')
const { createProcessor, renderBlock } = require('./processor')

function check(source, inputs, expected, options = {}) {
	for (const optimizations of [false, true]) {
		const p = createProcessor({ source, entry: 'probe', optimizations, ...options })
		assert.deepEqual(renderBlock(p, inputs, expected.length), expected.map(a => Float32Array.from(a)))
	}
}

test('the spelling of a literal determines its type', () => {
	check(`y, int n, bool b = probe(x) {
		y = x + 1e-3 + 5E+3 + 1.0
		n = 5 / 2
		b = true && !false
	}`, [[0]], [[5001.001], [2], [1]])
	for (const value of ['2147483648', '-2147483649', '+2147483648', '-(-2147483649)'])
		assert.throws(() => zampogna.buildGraph(`int y = f() { y = ${value}; }`), /invalid number/)
})

test('type names and boolean literals only match whole identifiers', () => {
	check(`y = probe(integer, float_value, bool2, trueish, falsehood) {
		y = integer + float_value + bool2 + trueish + falsehood
	}`, [[1], [2], [3], [4], [5]], [[15]])
})

test('declarations, initializers, arguments and operands require an exact type', () => {
	for (const [body, error] of [
		['y = 1', /assignment to y.*expected float, got int/],
		['y = x > 0.0', /expected float, got bool/],
		['y = x + 1', /expected float, got int/],
		['y = float(+true)', /numeric operands/],
		['y = float(true + false)', /numeric operands/],
		['y = true + x', /numeric operands/],
		['y = float(!x)', /expected bool/],
		['y = float(true && 1)', /expected bool/],
		['y = float(1 && true)', /expected bool, got int/],
		['y = float(x % 2)', /expected int, got float/],
		['y = x % 2.0', /expected int/],
		['y = sin(1)', /expected float/],
		['y = if (x) { y = x; } else { y = x; }', /condition.*expected bool/],
		['y = if (true) { y = x; } else { y = false; }', /expected float/],
		['y = delay1(y); @y = 0', /expected float/],
		['@b = 1; bool b = x > 0.0; y = float(delay1(b))', /expected bool/],
		['y = float(delay1(int x))', /unexpected declaration/]
	])
		assert.throws(() => zampogna.buildGraph('y = probe(x) { ' + body + '; }'), error, body)
})

test('overloads resolve by argument types and arity before expansion', () => {
	const source = `y = probe(x) {
		y = f(x) + float(f(2)) + f(x, false)
	}
	int y = f(int n) { y = n + 1; }
	y = f(x) { y = 2.0 * x; }
	y = f(x, bool b) { y = x + float(b); }`
	check(source, [[0, 1, 2]], [[3, 6, 9]])
	const program = JSON.parse(JSON.stringify(zampogna.buildGraph(source)))
	assert.throws(() => zampogna.flatten(program, 'f'), /error: ambiguous initial block: f/)
	assert.throws(() => zampogna.buildGraph(source + '\nbool b = f(float x) { b = bool(x); }'), /assigned twice/)
	assert.throws(() => zampogna.buildGraph(source.replace('f(2)', 'f(true)')), /no matching block: f\(bool\)/)
})

test('casts and constants of different types keep separate graph identities', () => {
	const source = `y, int n, bool gate = probe(x) {
		y = float(int(x)) + 1.0
		n = int(x) + 1
		gate = bool(x) == true
	}`
	const flat = zampogna.flatten(zampogna.buildGraph(source), 'probe')
	const { process } = zampogna.inspect(flat).optimized
	for (const op of ['NUMBER', 'CAST_EXPR'])
		assert.deepEqual(process.nodes.filter(n => n.op === op).map(n => n.type).sort(), ['bool', 'float', 'int'])
	check(source, [[-1.9, 0, 0.3]], [[0, 1, 1], [0, 1, 1], [1, 0, 1]])
})

test('integer division and casts truncate toward zero', () => {
	check(`int q, int r, int n = probe(x, int d) {
		n = int(x)
		q = n / d
		r = n % d
	}`, [[-7.9, 7.9, -6.5, 0.1, -2147483648], [3, -3, -3, 1, 2]],
	[[-2, -2, 2, 0, -1073741824], [-1, 1, 0, 0, 0], [-7, 7, -6, 0, -2147483648]])
})

test('integer addition, negation and multiplication wrap at 32 bits', () => {
	check(`int product, bool wraps, int low = probe(int n) {
		product = (n * 2147483647) % 17
		wraps = 2147483647 + 1 == -2147483648
		low = -(-2147483648)
	}`, [[-7, 7, 16777215]], [[-7, 7, 16777215].map(x => Math.imul(x, 2147483647) % 17),
		[1, 1, 1], Array(3).fill(-2147483648)])
})

test('invalid constant operands fail independently of optimization', () => {
	for (const [expr, error] of [
		['n / 0', /division by zero/],
		['n % (2 - 2)', /division by zero/],
		['-2147483648 / -1', /division overflow/],
		['-2147483648 % -1', /division overflow/],
		['int(2147483648.0)', /out of range/],
		['int(-2147483904.0)', /out of range/]
	]) {
		const source = `int y = probe(int n) { _ = n; y = ${expr}; }`
		for (const optimizations of [false, true])
			assert.throws(() => zampogna.compile(source, 'probe', 'C', { optimizations }), error)
	}
})

test('constant arithmetic errors keep the source location of an expanded block', () => {
	for (const expr of ['x / (2 - 2)', 'x % 0', 'x + int(2147483648.0)']) {
		const program = zampogna.buildGraph('include "math.crm"\nint y = probe(int n) { y = f(n); }', {
			filename: 'main.crm',
			resolve: (_, file) => file,
			readFile: () => `int y = f(int x) {\n y = ${expr}\n}`
		})
		const flat = JSON.parse(JSON.stringify(zampogna.flatten(program, 'probe')))
		for (const optimizations of [false, true])
			assert.throws(() => zampogna.compileGraph(flat, 'C', { optimizations }), /math\.crm:2: error: /)
	}
})

test('native casts, division and remainder use the target operators directly', () => {
	const source = 'int q, int r = probe(x, int d) { q = int(x) / d; r = int(x) % d; }'
	for (const target of ['C', 'cpp', 'd']) {
		const code = zampogna.compile(source, 'probe', target).at(-1).str
		assert.doesNotMatch(code, /crm_|214748364/)
		assert.match(code, target === 'd' ? /cast\(int\)/ : /\(int32_t\)/)
		assert.match(code, / \/ /)
		assert.match(code, / % /)
	}
})

test('a faster guard keeps integer operations in the active branch', () => {
	const source = `int y = probe(bool enabled, int d, x) {
		y = if (on) { y = int(x) / d + 10 % d; } else { y = 0; }
		bool on = enabled && d != 0
	}`
	const flat = zampogna.flatten(zampogna.buildGraph(source), 'probe')
	for (const optimizations of [false, true]) {
		const { process } = zampogna.inspect(flat, { controls: ['d', 'x'], optimizations }).optimized
		const on = process.nodes.find(n => n.name === 'on').outputs[0]
		for (const op of ['CAST_EXPR', 'DIV_EXPR', 'MOD_EXPR']) {
			const node = process.nodes.find(n => n.op === op)
			assert.equal(process.rates[node.outputs[0]], 'audio')
			assert.deepEqual(node.guards, [[on, 0]])
		}
	}
})

test('invalid constant operands in a dead branch are never evaluated', () => {
	check(`int y = probe(int n) {
		y = if (true) { y = n; } else { y = int(2147483648.0) % 0; }
	}`, [[1, -2]], [[1, -2]])
})

test('a zero initial divisor is valid in an inactive reset branch', () => {
	check(`int y = probe(int d) {
		int q = if (d != 0) { q = 10 / d; } else { q = 5; }
		y = delay1(q)
	}`, [[5, 0, 2, 1]], [[5, 2, 5, 5]])
})

test('typed delay state survives inactive arms, block boundaries and reset', () => {
	const source = `int n, bool edge = probe(bool on, bool x, int length) {
		n, edge = if (on) {
			n = (delay1(n) + 1) % length
			@n = -1
			edge = x && !delay1(x)
		} else {
			n = -1
			edge = false
		}
	}`
	const options = { controls: ['length'], initial: { length: 3, x: false } }
	for (const optimizations of [false, true]) {
		const p = createProcessor({ source, entry: 'probe', optimizations, ...options })
		const run = () => renderBlock(p, [[1, 0, 1, 1], [1, 0, 1, 0]], 2)
		const first = [Float32Array.of(0, -1, 1, 2), Float32Array.of(1, 0, 0, 0)]
		assert.deepEqual(run(), first)
		p.instance.length = 5
		assert.deepEqual(run()[0], Float32Array.of(3, -1, 4, 0))
		p.instance.reset()
		assert.deepEqual(run(), first)
	}
	for (const initial of [{ length: 2.5 }, { length: 2147483648 }, { length: -2147483649 }, { x: 2 }])
		assert.throws(() => zampogna.compile(source, 'probe', 'C', { initial }), /Invalid initial/)
	for (const target of zampogna.targets)
		assert.ok(zampogna.compile(source, 'probe', target, options).length)
})

test('integer min, max and abs keep low bits until an explicit float conversion', () => {
	check(`int a, int b, bool rounded = probe(int x) {
		a = min(abs(x), 16777217) % 10
		b = max(x, -16777217) % 10
		rounded = float(16777217) == 16777216.0
	}`, [[-20000000, -2, 20000000]], [[7, 2, 7], [-7, -2, 0], [1, 1, 1]])
})

test('integer control defaults and delay initializers keep the same low bits', () => {
	const source = `int a, int b = probe(int n) {
		a = n % 10
		b = delay1(n) % 10
	}`
	const options = { controls: ['n'], initial: { n: 16777217 } }
	for (const optimizations of [false, true]) {
		const p = createProcessor({ source, entry: 'probe', optimizations, ...options })
		const run = () => renderBlock(p, [[0, 0]], 2)
		assert.deepEqual(run(), [Float32Array.of(7, 7), Float32Array.of(7, 7)])
		p.instance.n = -2.75
		assert.deepEqual(run(), [Float32Array.of(-2, -2), Float32Array.of(7, -2)])
		p.instance.reset()
		assert.deepEqual(run(), [Float32Array.of(-2, -2), Float32Array.of(7, -2)])
	}
	const [header, code] = zampogna.compile(source, 'probe', 'C', options)
	assert.match(header.str, /int32_t n;/)
	assert.match(header.str, /int32_t n_z1;/)
	assert.match(code.str, /instance->n = 16777217;/)
	assert.match(code.str, /instance->n = \(int32_t\)\(value\);/)
})

test('type errors identify the source file, line and operation', () => {
	for (const sourceMap of [false, true]) {
		const options = {
			sourceMap, filename: 'main.crm',
			resolve: (_, file) => file,
			readFile: () => 'y = lowpass(x) {\n y = x + 1;\n}'
		}
		assert.throws(() => zampogna.buildGraph('include "filter.crm"', options),
			/filter\.crm:2: error: type mismatch in \+: expected float, got int/)
		assert.throws(() => zampogna.buildGraph('y = probe(x) { y = delay1(y) + x;\n @y = 0; }', options),
			/main\.crm:2: error: type mismatch in assignment to @y/)
		assert.throws(() => zampogna.buildGraph('y = probe(x) {\n y = sin(x, x); }', options),
			/main\.crm:2: error: sin requires 1 input, got 2/)
		assert.throws(() => zampogna.buildGraph('y = probe(x) {\n y, _ = delay1(x); }', options),
			/main\.crm:2: error: delay1 has one output but assignment expects 2/)
		assert.throws(() => zampogna.buildGraph('y = probe(x) { y = x;\n @missing = 0.0; }', options),
			/main\.crm:2: error: cannot set initial value of undefined: missing/)
	}
})

test('only fold casts that agree across float and double targets', () => {
	const source = `int a, int b, bool c, bool d, y = probe(x) {
		a = int(3.75)
		b = int(0.999999999)
		c = bool(1e-50)
		d = bool(2)
		y = x + float(16777217)
	}`
	const flat = zampogna.flatten(zampogna.buildGraph(source), 'probe')
	const { process } = zampogna.inspect(flat).optimized
	assert.deepEqual(process.nodes.filter(n => n.op === 'CAST_EXPR').map(n => n.type), ['int', 'bool'])
	check(source, [[0]], [[3], [0], [1], [1], [16777216]])
})

test('the browser demo uses discrete steps for integer and boolean controls', () => {
	const source = 'y = probe(x, int n, bool on, gain) { y = x * float(n) * float(on) * gain; }'
	const [html] = zampogna.compile(source, 'probe', 'js', { controls: ['n', 'on', 'gain'] })
	assert.match(html.str, /id="n"[^>]*step="1"/)
	assert.match(html.str, /id="on"[^>]*step="1"/)
	assert.match(html.str, /id="gain"[^>]*step="any"/)
})
