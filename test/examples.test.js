const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { targets } = require('../src/zampogna')
const examples = require('../examples')
const { compile, loadProcessor, createProcessor, renderBlock, near, magnitude } = require('./processor')

const baxandallMidpointMatrix48k = [
	-0.3541201353, -0.136194244, 0.1666767299, 0.03048247658, 0.479203105, -0.509685576,
	-1.188094497, 0.6921623349, -1.503207684, 0.1889548153, 0.3151130378, -0.5040677786,
	0.1660256535, -0.1716433465, -0.6698843241, 0.1584723443, -0.1640900373, 0.005617693067,
	0.2899197936, 0.206012398, 1.513145924, 0.7191583514, -1.22322619, -0.495932132,
	0.4559454024, 0.03436904028, -0.156738326, -0.1223692968, -0.3873163164, -0.490314424,
	-0.8981747627, -0.1018252075, 0.009938398376, -0.09188681096, -0.908113122
]

function omega3(x) {
	if (x < -3.341459552768620)
		return 0
	if (x < 8) {
		const a = -1.314293149877800e-3
		const b = 4.775931364975583e-2
		const c = 3.631952663804445e-1
		const d = 6.313183464296682e-1
		return ((a * x + b) * x + c) * x + d
	}
	return x - Math.log(x)
}

function omega4(x) {
	const y = omega3(x)
	return y - (y - Math.exp(x - y)) / (y + 1)
}

const sampleRate = 48000
const impulse = new Float32Array(4096)
impulse[0] = 1

function example(entry, params, outputs = ['y']) {
	const preset = examples[entry]
	const name = preset.group === 'wdf' ? 'wdf_' + entry : entry
	return { ...preset, initial: { ...preset.initial, ...params }, name, sampleRate, outputs }
}

function comparison(name, initial = {}, externals = {}) {
	return {
		name: 'wdf_comp_' + name,
		file: `examples/wdf_comp/crm/${name}/${name}.crm`,
		entry: 'paper_' + name,
		controls: Object.keys(initial),
		initial,
		sampleRate,
		outputs: ['y'],
		externals
	}
}

const amp = example('amp')
const stereo = example('stereo_amp')
const hold = example('sample_hold')
const tremolo = example('tremolo')
const saw = example('saw')
const eq3 = example('eq3')
const regalia = example('regalia', { peak: 1 })
const equalizer = example('fx_eq_3band')

const rc = example('rc_lowpass', {}, ['low'])
const rcHigh = example('rc_highpass', {}, ['high'])
const rl = example('rl_split', {}, ['low', 'high'])
const seriesRLC = example('series_rlc', {}, ['low', 'band', 'high'])
const parallelRLC = example('parallel_rlc', {}, ['band', 'notch'])
const allpass = example('allpass', {}, ['allpass'])

const phaser = example('fx_phaser')
const compressor = example('fx_comp')
const noiseGate = example('fx_noise_gate')
const cabinet = example('fx_cab')
const drive = example('fx_drive')
const distortion = example('fx_dist')
const fuzz = example('fx_fuzz')
const wah = example('fx_wah')

const inverting = example('inv_distortion')
const nonInverting = example('noninv_distortion')
const clipper = example('diode_clipper')
const collector = example('common_collector')
const lpg = example('buchla_lpg', { offset: 0.0625, fb: 0.625 })
const buchla = example('buchla')
const rig = example('guitar_rig')
const autoWah = example('auto_wah')
const clipCompare = example('clipper')
const sidechain = example('sidechain')
const spring = example('spring')

const paperRC = comparison('rc_lowpass')
const reducedRC = { ...paperRC, name: 'wdf_comp_rc_lowpass_reduced', entry: 'paper_rc_lowpass_reduced' }
const comparisons = [
	paperRC, reducedRC,
	comparison('preamp_eq'),
	comparison('diode_clipper', {}, { wdf_log: Math.log, wdf_sign: Math.sign, wdf_omega4: omega4 }),
	comparison('baxandall_eq', { bass: 0.5, treble: 0.5 }, {
		baxandall_scattering: index => baxandallMidpointMatrix48k[index]
	})
]

const impulseExamples = [
	tremolo, rig, autoWah, clipCompare, sidechain,
	eq3, regalia, phaser, cabinet, equalizer, compressor, noiseGate,
	drive, distortion, fuzz, wah, inverting, nonInverting, clipper, collector,
	rc, rcHigh, rl, seriesRLC, parallelRLC, allpass,
	example('lc_ladder', {}, ['low']),
	example('guitar_pickup'),
	example('mass_spring_damper', {}, ['position']),
	...comparisons
]

function compileProcessor(entry, source, externals = {}) {
	const files = compile({ entry, source, controls: [] }, 'js')
	return loadProcessor(files, 48000, externals)
}

function render(processor, input, blockSizes) {
	const output = new Float32Array(input.length)
	let offset = 0

	for (const size of blockSizes) {
		const inputBlock = input.subarray(offset, offset + size)
		const outputBlock = output.subarray(offset, offset + size)
		processor.process([[inputBlock]], [[outputBlock]], {})
		offset += size
	}

	assert.equal(offset, input.length)
	return output
}

function renderOutputs(processor, input, outputCount) {
	return renderBlock(processor, [input], outputCount)
}

test('a block resolves names where it was defined, including nested blocks', () => {
	const processor = compileProcessor('main', `k = 2.0
		y = times(x) { y = x * k; }
		y = outer(x) {
			k = 3.0
			y = inner(x) { y = times(x) + k; }
			y = caller(x) {
				k = 4.0
				y = inner(x) + k
			}
			y = caller(x)
		}
		y = main(x) { y = outer(x); }
	`)
	assert.deepEqual(render(processor, Float32Array.of(1, 2), [2]), Float32Array.of(9, 11))
})

test('global and local assignments can discard different block outputs', () => {
	const processor = compileProcessor('main', `_, k = pair(3.0)
		a, b = pair(x) { a = x + 1.0; b = 2.0 * x; }
		y = main(x) {
			t, _ = pair(x)
			y = t * k
		}
	`)
	assert.deepEqual(render(processor, Float32Array.of(1, 2), [2]), Float32Array.of(12, 18))
})

test('initializers resolve forward references but only initialize local variables', () => {
	const processor = compileProcessor('main', `y = main(x) {
		@t = k
		y = delay1(t)
		t = k * x
		k = 2.0
	}`)
	assert.deepEqual(render(processor, Float32Array.of(3, 4), [2]), Float32Array.of(2, 6))
	assert.throws(() => compileProcessor('main', 'k = 2.0; y = main(x) { @k = 1.0; y = k * x; }'),
		/initial value of undefined: k/)
})

test('a scalar expression cannot fill multiple outputs', () => {
	for (const rhs of ['x', 'x + 1.0', 'external(x)'])
		assert.throws(() => compileProcessor('main', `y = main(x) { y, _ = ${rhs}; }`), /one output/i)
})

test('blocks and values have distinct uses within a scope', () => {
	const source = stmt => `y = main(x) { t = twice(v) { t = 2.0 * v; }; ${stmt}; y = twice(x); }`
	assert.throws(() => compileProcessor('main', source('twice = x')), /assigned twice.*twice/)
	assert.throws(() => compileProcessor('main', source('@twice = 1')), /initial value.*block.*twice/)
	assert.throws(() => compileProcessor('main', source('t = x()')), /x is not callable/)
})

test('a block cannot redefine the built-in delay', () => {
	assert.throws(() => compileProcessor('main', `y = delay1(x) { y = 2.0 * x; }
		y = main(x) { y = delay1(x); }`), /delay1 is a reserved keyword/)
})

test('a generated block suffix cannot shadow a caller variable', () => {
	const processor = compileProcessor('caller', `y = twice(x) {
		t = x + 1.0
		y = t + t
	}
	y = caller(x) {
		t_2 = 2.0 * x
		y = t_2 + twice(t_2)
	}`)
	assert.deepEqual(render(processor, Float32Array.of(1, 2), [2]), Float32Array.of(8, 14))
})

test('audio input names can overlap generated arguments', () => {
	const processor = compileProcessor('gain', 'y = gain(nSamples) { y = nSamples * 2.0; }')
	assert.deepEqual(render(processor, Float32Array.of(1, 2), [2]), Float32Array.of(2, 4))
})

test('control names stay distinct from reset and change tracking fields', () => {
	const files = compile({
		entry: 'scale', controls: ['firstRun', 'g', 'g_z1', 'g_CHANGED'],
		source: 'y = scale(x, firstRun, g, g_z1, g_CHANGED) { y = x * (firstRun + g + g_z1 + g_CHANGED); }'
	}, 'js')
	const processor = loadProcessor(files, 48000)
	Object.assign(processor.instance, { firstRun: 1, g: 2, g_z1: 3, g_CHANGED: 4 })
	const input = Float32Array.of(1, 2)
	assert.deepEqual(render(processor, input, [1, 1]), Float32Array.of(10, 20))
	processor.instance.g_z1 = 5
	processor.instance.reset()
	assert.deepEqual(render(processor, input, [2]), Float32Array.of(12, 24))
})

test('AudioWorklet controls can have the same names as processor methods', () => {
	const controls = ['reset', 'reset_', 'process', 'init', 'setSampleRate']
	const source = 'y = scale(x, reset, reset_, process, init, setSampleRate) { y = x * (reset + reset_ + process + init + setSampleRate); }'
	const processor = loadProcessor(compile({ entry: 'scale', controls, source }, 'js'), 48000)
	for (const [i, id] of controls.entries())
		processor.port.onmessage({ data: { type: 'paramChange', id, value: i + 1 } })
	processor.instance.reset()
	processor.instance.setSampleRate(96000)
	assert.deepEqual(render(processor, Float32Array.of(1, 2), [1, 1]), Float32Array.of(15, 30))
})

test('D escapes keywords in inputs and branch results', () => {
	const source = 'y = choose(in, bool out) { ref = if (out) { ref = in; } else { ref = 0.0; }; y = ref; }'
	const [code] = compile({ entry: 'choose', controls: ['out'], source }, 'd')
	assert.doesNotMatch(code.str, /\b(in|out|ref)\b/)
	assert.match(code.str, /float ref_;/)
})

test('target keywords keep their public parameter names', () => {
	const entry = 'scale'
	const controls = ['switch', 'switch_']
	const source = 'y = scale(in, switch, switch_) { y = in * (switch - switch_); }'
	const example = { source, entry, controls, initial: { switch: 3, switch_: 1 } }
	const processor = loadProcessor(compile(example, 'js'), 48000)
	assert.deepEqual(render(processor, Float32Array.of(1, 2), [2]), Float32Array.of(2, 4))

	const [header, code] = compile(example, 'C')
	assert.doesNotMatch(header.str, /float switch;/)
	assert.match(code.str, /case scale_param_switch:\s+return instance->switch__;/)
	assert.match(code.str, /case scale_param_switch_:\s+return instance->switch_;/)
	const [, cpp] = compile(example, 'cpp')
	assert.match(cpp.str, /::getswitch\(\)/)
	assert.doesNotMatch(cpp.str, /\bswitch\b/)
})

test('MATLAB emits valid state names, logical operators and block endings', () => {
	const source = 'y = choose(_x, bool end) { y = if (!end) { y = delay1(_x); } else { y = float(_x != 0.0); }; }'
	const [code] = compile({ entry: 'choose', controls: ['end'], source }, 'MATLAB')
	assert.doesNotMatch(code.str, /\b_|!|\b(endfor|endif|endfunction)\b/)
	assert.match(code.str, /end_local = \(end_ ~= 0\);/)
	assert.match(code.str, /~\(end_local\)/)
	assert.match(code.str, /~= 0/)
	assert.match(code.str, /y_out_ = zeros\(1, nSamples\)/)
})

test('long chains compile without exhausting the call stack', () => {
	const n = 2000
	const steps = Array.from({ length: n }, (_, i) => `v${i + 1} = v${i} + 1.0;`)
	const source = `y = chain(x) { v0 = x; ${steps.join('\n')} y = v${n}; }`
	const processor = compileProcessor('chain', source)
	assert.deepEqual(render(processor, Float32Array.of(1, 2), [2]), Float32Array.of(n + 1, n + 2))
})

test('cycles report which schedule failed', () => {
	assert.throws(() => compileProcessor('loop', 'y = loop(x) { y = x + y; }'), /loop in scheduling/)
	assert.throws(() => compileProcessor('loop', 'y = loop() { y = delay1(y); }'), /loop in init scheduling/)
	assert.throws(() => compileProcessor('loop', 'y = loop(x) { y = loop(x); }'), /recursive block/)
})

test('expanded blocks share expressions through aliases and keep output names', () => {
	const source = `y = square(t) { y = t * t; }
		a, b = pair(x) {
			a = square(x + 3.0)
			s = x + 3.0
			b = s * (x + 3.0)
		}`
	const [, code] = compile({ source, entry: 'pair', controls: [] }, 'C')
	assert.equal(code.str.match(/ \+ 3\.0f/g).length, 1)
	assert.equal(code.str.match(/ \* /g).length, 1)
	assert.match(code.str, /float \*a_out_, float \*b_out_/)
})

test('a named coefficient and a direct use share one cached value', () => {
	const source = 'y = mix(x, g) { k = factor(g); y = x * k + factor(g); }'
	const [, code] = compile({ source, entry: 'mix', controls: ['g'] }, 'C')
	assert.equal(code.str.match(/factor\(/g).length, 1)
	assert.doesNotMatch(code.str, /instance->k = instance->/)
})

test('external calls keep their function and argument order', () => {
	const processor = compileProcessor('mix', `a, b, c = mix(x) {
		a = diff(x, 2.0)
		b = diff(2.0, x)
		c = sum(x, 2.0)
	}`, { diff: (x, y) => x - y, sum: (x, y) => x + y })
	const [a, b, c] = renderOutputs(processor, Float32Array.of(3), 3)
	assert.deepEqual([a[0], b[0], c[0]], [1, -1, 5])
})

test('shared calls follow their own input rates and control dependencies', () => {
	let calls = 0
	const processor = createProcessor({
		source: `y = twice(t) { y = probe(t) + probe(t); }
			a, b = pair(x, g, h) {
				a = twice(g) + twice(h)
				b = probe(g) * x + twice(x) + twice(fs)
			}`,
		entry: 'pair', controls: ['g', 'h'], parameters: { g: 2, h: 2 }, sampleRate: 10,
		externals: { probe: t => { calls++; return t } }
	})
	function run(expectedCalls) {
		const result = renderOutputs(processor, Float32Array.of(1, 3), 2)
		assert.equal(calls, expectedCalls)
		calls = 0
		return result.map(out => Array.from(out))
	}
	assert.deepEqual(run(5), [[8, 8], [24, 32]])
	assert.deepEqual(run(2), [[8, 8], [24, 32]])
	processor.instance.h = 4
	assert.deepEqual(run(3), [[12, 12], [24, 32]])
	processor.instance.setSampleRate(20)
	assert.deepEqual(run(5), [[12, 12], [44, 52]])
})

test('common calls stay in their own branch, including nested branches', () => {
	const calls = []
	const processor = compileProcessor('select', `y = select(x) {
		y = if (x > 0.0) {
			y = if (x > 1.0) { y = f(x) + f(x); } else { y = f(x); }
		} else { y = 0.0; }
	}`, { f: x => { calls.push(x); return x } })
	assert.deepEqual(render(processor, Float32Array.of(-1, 1, 2), [3]), Float32Array.of(0, 1, 4))
	assert.deepEqual(calls, [1, 2])
})

test('sharing a next value preserves independent delay initializers and reset calls', () => {
	let calls = 0
	const processor = compileProcessor('pair', `a, b = pair(x) {
		s = x + 1.0
		t = x + 1.0
		@s = seed()
		@t = seed()
		a = delay1(s)
		b = delay1(t)
	}`, { seed: () => ++calls })
	for (const first of [1, 3]) {
		processor.instance.reset()
		const [a, b] = renderOutputs(processor, Float32Array.of(8, 9), 2)
		assert.deepEqual(a, Float32Array.of(first, 9))
		assert.deepEqual(b, Float32Array.of(first + 1, 9))
	}
})

test('identical delay inputs share work separately at initialization and at audio rate', () => {
	const calls = []
	const processor = compileProcessor('pair', `a, b = pair(x) {
		a = delay1(f(x))
		b = delay1(f(x))
	}`, { f: x => { calls.push(x); return x + 1 } })
	const [a, b] = renderOutputs(processor, Float32Array.of(2, 3), 2)
	assert.deepEqual(a, Float32Array.of(1, 3))
	assert.deepEqual(b, a)
	assert.deepEqual(calls, [0, 2, 3])
})

test('initial values can reference the same variable in multiple delays', () => {
	const processor = compileProcessor('pair', `y = pair(x) {
		a = x
		b = 2.0 * x
		@a = seed
		@b = seed
		seed = x + 3.0
		y = delay1(a) + delay1(b)
	}`)
	assert.deepEqual(render(processor, Float32Array.of(1, 2), [2]), Float32Array.of(6, 3))
})

test('invalid input names and non-finite initial values fail before generation', () => {
	const example = { entry: 'amp', source: 'y = amp(x, g) { y = x * g; }', controls: ['g'] }
	assert.throws(() => compile({ ...example, controls: ['gain'] }, 'cpp'), /Unknown control.*gain/)
	assert.throws(() => compile({ ...example, initial: { gain: 1 } }, 'cpp'), /Unknown input.*gain/)
	assert.throws(() => compile({ ...example, initial: { g: 'NaN' } }, 'cpp'), /Invalid initial value.*g/)
})

test('logical operators return numeric zero or one', () => {
	const processor = compileProcessor('logic', `bool a, bool b, bool c = logic(bool x) {
		a = x && true
		b = x || false
		c = !x
	}`)
	const [a, b, c] = renderOutputs(processor, Float32Array.of(0, -2, 3), 3)
	assert.deepEqual(a, Float32Array.of(0, 1, 1))
	assert.deepEqual(b, a)
	assert.deepEqual(c, Float32Array.of(1, 0, 0))
})

test('changing sample rate refreshes coefficients and preserves delay state', () => {
	const processor = createProcessor({
		source: 'y = scaled(x, g) { y = delay1(x) * (g / fs); }',
		entry: 'scaled',
		controls: ['g'],
		parameters: { g: 48000 },
		sampleRate: 48000
	})
	const input = Float32Array.of(1, 2)
	assert.deepEqual(render(processor, input, [2]), Float32Array.of(0, 1))
	processor.instance.setSampleRate(96000)
	assert.deepEqual(render(processor, input, [1, 1]), Float32Array.of(1, 0.5))
	processor.instance.reset()
	assert.deepEqual(render(processor, input, [2]), Float32Array.of(0, 0.5))
})

test('a generator needs no audio input and accepts numeric slider values', () => {
	const example = { entry: 'source', source: 'y = source(g) { y = 1.0 + g; }', controls: ['g'], initial: { g: 0.25 } }
	const files = compile(example, 'js')
	const processor = loadProcessor(files, 48000)
	assert.equal(processor.instance.g, 0.25)
	assert.match(files[0].str, /value="0\.25"/)
	processor.port.onmessage({ data: { type: 'paramChange', id: 'g', value: '0.5' } })
	const output = new Float32Array(3)
	processor.process([], [[output]], {})
	assert.deepEqual(output, Float32Array.of(1.5, 1.5, 1.5))
	assert.doesNotMatch(files[0].str, /getUserMedia/)

	const vst = compile(example, 'VST2').at(-1).str
	assert.match(vst, /setNumInputs\(0\)/)
	assert.match(vst, /vst_strncpy\(text, .*kVstMaxParamStrLen\)/)
})

function referenceImpulse(length, sampleRate, cutoff) {
	const capacitance = 1e-6
	const frequency = 80 * 100 ** cutoff
	const resistance = 1 / (2 * Math.PI * frequency * capacitance)
	const portResistance = 0.5 / (capacitance * sampleRate)
	const reflection = portResistance / (resistance + portResistance)
	const output = new Float64Array(length)
	let delayed = 0

	for (let i = 0; i < length; i++) {
		const input = i === 0 ? 1 : 0
		const incident = delayed - 2 * reflection * (delayed + input)
		output[i] = 0.5 * (incident + delayed)
		delayed = incident
	}

	return output
}

function writeImpulsePlot(example, series) {
	const width = 800
	const height = 320
	const padding = 50
	const parameters = Object.entries(example.initial)
	const labels = []
	for (let i = 0; i < parameters.length; i += 5) {
		const line = parameters.slice(i, i + 5).map(([name, value]) => `${name} ${value}`).join(', ')
		labels.push(`<text x="${padding}" y="${43 + 16 * labels.length}" font-family="sans-serif" font-size="12">${line}</text>`)
	}
	const top = padding + 16 * Math.max(0, labels.length - 1)
	const colors = ['#1769aa', '#2e7d32', '#8e24aa', '#d84315']
	const values = series.flatMap(item => Array.from(item.data))
	const minimum = Math.min(0, ...values)
	const maximum = Math.max(0, ...values)
	const range = maximum - minimum || 1
	const length = series[0].data.length
	const x = index => padding + index * (width - 2 * padding) / (length - 1)
	const y = value => top + (maximum - value) * (height - top - padding) / range
	const points = data => Array.from(data, (value, index) => `${x(index)},${y(value)}`).join(' ')
	const curves = series.map((item, index) =>
		`<polyline points="${points(item.data)}" fill="none" stroke="${item.color || colors[index]}" stroke-width="${item.reference ? 4 : 2}"${item.reference ? ' stroke-dasharray="7 5"' : ''}/>`
	).join('\n')
	const legend = series.map((item, index) => {
		const legendX = width - padding - (series.length - index) * 105
		const color = item.color || colors[index]
		return `<line x1="${legendX}" y1="42" x2="${legendX + 25}" y2="42" stroke="${color}" stroke-width="${item.reference ? 4 : 2}"${item.reference ? ' stroke-dasharray="7 5"' : ''}/>
<text x="${legendX + 30}" y="46" font-family="sans-serif" font-size="12">${item.label}</text>`
	}).join('\n')
	const outputDirectory = path.join(__dirname, '..', 'build', 'plots')
	const outputFile = path.join(outputDirectory, `${example.name}-impulse.svg`)

	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">
<rect width="100%" height="100%" fill="white"/>
<text x="${padding}" y="25" font-family="sans-serif" font-size="18">${example.name} impulse response — ${example.sampleRate} Hz</text>
${labels.join('\n')}
<line x1="${padding}" y1="${y(0)}" x2="${width - padding}" y2="${y(0)}" stroke="#777"/>
<line x1="${padding}" y1="${top}" x2="${padding}" y2="${height - padding}" stroke="#777"/>
${curves}
<text x="${padding}" y="${height - 15}" font-family="sans-serif" font-size="12">0</text>
<text x="${width - padding}" y="${height - 15}" text-anchor="end" font-family="sans-serif" font-size="12">${length - 1} samples</text>
<text x="8" y="${y(minimum) + 4}" font-family="sans-serif" font-size="12">${minimum.toPrecision(3)}</text>
${legend}
</svg>
`

	fs.mkdirSync(outputDirectory, { recursive: true })
	fs.writeFileSync(outputFile, svg)
	console.log(`Impulse response: ${path.relative(path.join(__dirname, '..'), outputFile)}`)
}

test('delay1(delay1(x)) delays by two samples across blocks and after reset', () => {
	const processor = compileProcessor('cascade', 'y = cascade(x) { y = delay1(delay1(x)); }')
	const input = Float32Array.of(1, 2, 3, 4)
	const expected = Float32Array.of(0, 0, 1, 2)

	assert.deepEqual(render(processor, input, [1, 1, 2]), expected)
	processor.instance.reset()
	assert.deepEqual(render(processor, input, [4]), expected)
})

test('feedback reads the previous state of both delays', () => {
	const processor = compileProcessor('feedback', `y = feedback(x) {
		a = x + delay1(b)
		b = 0.5 * delay1(a)
		@a = 0.0
		@b = 0.0
		y = a
	}`)
	const input = Float32Array.of(1, 0, 0, 0)

	assert.deepEqual(render(processor, input, [4]), Float32Array.of(1, 0, 0.5, 0))
})

test('delays keep the two outputs of an if independent', () => {
	const processor = compileProcessor('split', `y, z = split(x) {
		a, b = if (x > 0.0) {
			a = x
			b = 2.0 * x
		} else {
			a = 3.0 * x
			b = 4.0 * x
		}
		@a = 5.0
		@b = 7.0
		y = delay1(a)
		z = delay1(delay1(b))
	}`)
	const [y, z] = renderOutputs(processor, Float32Array.of(1, -2, 3, -4), 2)

	assert.deepEqual(y, Float32Array.of(5, 1, -6, 3))
	assert.deepEqual(z, Float32Array.of(7, 7, 2, -8))
})

test('pruning a middle if output preserves both arms and local delay updates', () => {
	const processor = compileProcessor('split', `a, b = split(x) {
		a, unused, b = if (x > 0.0) {
			a = x
			unused = dropped(x)
			b = delay1(x)
		} else {
			a = -x
			unused = dropped(-x)
			b = 2.0 * delay1(x)
		}
	}`)
	const [a, b] = renderOutputs(processor, Float32Array.of(1, -2, 3, -4), 2)
	assert.deepEqual(a, Float32Array.of(1, 2, 3, 4))
	assert.deepEqual(b, Float32Array.of(0, 0, 1, -4))
})

test('a branch advances its own delays only while active', () => {
	const processor = compileProcessor('hold', `y = hold(x) {
		y = if (x > 0.0) {
			s = x
			@s = 3.0
			y = delay1(s)
		} else {
			y = 0.0
		}
	}`)
	const input = Float32Array.of(-1, 1, -2, 4)
	const expected = Float32Array.of(0, 3, 0, 1)

	assert.deepEqual(render(processor, input, [2, 2]), expected)
	processor.instance.reset()
	assert.deepEqual(render(processor, input, [4]), expected)
})

test('a delay follows its call site even when the input comes from outside', () => {
	const processor = compileProcessor('gatedDelay', `y = previous(t) { y = delay1(t); }
		a, b, c, d = gatedDelay(x) {
			p = delay1(x)
			a, b, c, d = if (x > 0.0) {
				t = x
				a = p
				b = delay1(x)
				c = delay1(t)
				d = previous(x)
			} else {
				a = 0.0
				b = 0.0
				c = 0.0
				d = 0.0
			}
		}`)
	const [outer, direct, alias, call] = renderOutputs(processor, Float32Array.of(10, -20, 30, 40), 4)
	assert.deepEqual(outer, Float32Array.of(0, 0, -20, 30))
	assert.deepEqual(direct, Float32Array.of(0, 0, 10, 30))
	assert.deepEqual(alias, direct)
	assert.deepEqual(call, direct)
})

test('nested delays advance only when all enclosing branches are selected', () => {
	const processor = compileProcessor('nested', `y = nested(x) {
		y = if (x > 0.0) {
			y = if (x < 4.0) { y = delay1(delay1(x)); } else { y = delay1(x); }
		} else { y = 0.0; }
	}`)
	const input = Float32Array.of(1, -2, 3, 4, 2, -1, 5, 1)
	assert.deepEqual(render(processor, input, [2, 3, 3]), Float32Array.of(0, 0, 0, 0, 1, 0, 4, 3))
})

test('a delay can capture feedback computed outside its branch', () => {
	const processor = compileProcessor('capture', `y, t = capture(x) {
		y = if (x > 0.0) { y = delay1(t) + 1.0; } else { y = 0.0; }
		t = 2.0 * y
		@t = 0.0
	}`)
	const [y, t] = renderOutputs(processor, Float32Array.of(1, -1, 1, 1), 2)
	assert.deepEqual(y, Float32Array.of(1, 0, 3, 7))
	assert.deepEqual(t, Float32Array.of(2, 0, 6, 14))
})

test('normalizing an if preserves the history of a separate conditional', () => {
	const processor = compileProcessor('splitState', `a, b = splitState(x) {
		a, b = if (x > 0.0) { a = x; b = t; } else { a = 0.0; b = 0.0; }
		t = if (x != 0.0) { t = a + delay1(x); } else { t = 0.0; }
	}`)
	// The second if saves -2 even though the first ignores t, and keeps -2 when x is zero.
	const [, b] = renderOutputs(processor, Float32Array.of(1, -2, 0, 3), 2)
	assert.deepEqual(b, Float32Array.of(1, 0, 0, 1))
})

test('a branch can save a value computed from its own output', () => {
	let calls = 0
	const processor = compileProcessor('late', `y = late(x) {
		y = if (bool(positive(x))) {
			s = z + z
			@s = 1.0
			y = delay1(s)
		} else {
			y = 0.0
		}
		z = y * x
	}`, {
		positive: x => {
			calls++
			return x > 0
		}
	})
	const input = Float32Array.of(2, -1, 3, 1)
	assert.deepEqual(render(processor, input, [2, 2]), Float32Array.of(1, 0, 4, 24))
	assert.equal(calls, input.length)
})

test('if outputs used in the sample loop stay local', () => {
	const source = 'y = choose(x) { y = if (x > 0.0) { y = x; } else { y = -x; }; }'
	const [header, code] = compile({ entry: 'choose', source, controls: [] }, 'C')
	assert.doesNotMatch(header.str, /float y;/)
	assert.match(code.str, /float y;\s+if \(/)
	assert.doesNotMatch(code.str, /instance->y\b/)
})

test('a local if output can be named i without shadowing the loop index', () => {
	const processor = compileProcessor('absolute', `y = absolute(x) {
		i = if (x > 0.0) { i = x; } else { i = -x; }
		y = i
	}`)
	assert.deepEqual(render(processor, Float32Array.of(2, -3), [2]), Float32Array.of(2, 3))
})

test('normalized feedback takes the matching value from each branch', () => {
	const processor = compileProcessor('feedback', `y1 = feedback(x) {
		previous1 = delay1(t1)
		previous2 = delay1(t2)
		y1, y2 = if (x > 0.5) {
			y1 = previous1
			y2 = t2
		} else {
			y1 = t1
			y2 = previous2
		}
		t1 = y2 + x
		t2 = y1
		@t1 = 0.0
		@t2 = 0.0
	}`)
	const input = Float32Array.of(1, 2, -1, -2, 3, 4)
	assert.deepEqual(render(processor, input, [3, 3]), Float32Array.of(0, 1, 0, -2, -2, 1))
})

test('sample and hold repeats samples across buffer boundaries', () => {
	const x = Float32Array.from({ length: 128 }, (_, i) => i)
	for (const period of [1, 2, 7, 16, 64]) {
		const p = effect(hold, { period })
		assert.deepEqual(render(p, x, [9, 54, 65]), x.map((_, i) => x[i - i % period]))
	}
})

test('sample and hold freezes its state during bypass', () => {
	for (const optimizations of [false, true]) {
		const processor = effect({ ...hold, optimizations }, { period: 2 })
		function run(bypass, ...samples) {
			processor.instance.bypass = bypass
			return Array.from(renderBlock(processor, [samples])[0])
		}

		assert.deepEqual(run(1, 9), [9])
		assert.deepEqual(run(0, 1, 2, 3), [1, 1, 3])
		assert.deepEqual(run(1, 8, 7), [8, 7])
		assert.deepEqual(run(0, 4, 5), [3, 5])
		processor.instance.reset()
		assert.deepEqual(run(0, 6, 7), [6, 6])
	}
})

test('delay initialization evaluates both constant and input-dependent ifs', () => {
	const processor = compileProcessor('initial', `y = initial(x) {
		k = if (true) { k = 2.0; } else { k = 3.0; }
		z = if (x > 0.0) { z = x; } else { z = k; }
		y = delay1(z)
	}`)
	const input = Float32Array.of(1, -1, 3)
	assert.deepEqual(render(processor, input, [1, 2]), Float32Array.of(2, 1, 2))
})

test('reset initializes a local delay even when its branch starts inactive', () => {
	let calls = 0
	const processor = compileProcessor('seeded', `a, b = seeded(x) {
		a = if (x > 0.0) {
			start = if (x > 2.0) { start = unused(); } else { start = seed(); }
			t = delay1(t) + 1.0
			@t = start
			a = t
		} else { a = 0.0; }
		b = delay1(a)
	}`, { seed: () => 4 * ++calls })
	for (const seed of [4, 8]) {
		processor.instance.reset()
		const [a, b] = renderOutputs(processor, Float32Array.of(-1, 1, 1), 2)
		assert.deepEqual(a, Float32Array.of(0, seed + 1, seed + 2))
		assert.deepEqual(b, Float32Array.of(0, 0, seed + 1))
	}
	assert.equal(calls, 2)
})

test('a delay uses the selected initial value after if normalization', () => {
	const processor = compileProcessor('initial', `y = initial(x) {
		a, b = if (x > 0.0) { a = x; b = t; } else { a = 1.0 - x; b = 2.0 * t; }
		t = a + 1.0
		y = delay1(t) + b
	}`)
	assert.deepEqual(render(processor, Float32Array.of(1, -2, 3), [1, 2]), Float32Array.of(4, 10, 8))
})

test('unused delays do not run initializers', () => {
	const processor = compileProcessor('live', `y = live(x) {
		s = x
		@s = unused()
		dropped = delay1(s)
		y = x
	}`)
	assert.deepEqual(render(processor, Float32Array.of(1, 2), [2]), Float32Array.of(1, 2))
})

test('a control shared by both branches survives changes to the selector', () => {
	const source = `y = choose(x, g, h) {
		k = scale(g)
		a = if (h > 0.0) { a = k * k; } else { a = -k; }
		y = x * a
	}`
	let calls = 0
	const files = compile({ entry: 'choose', source, controls: ['g', 'h'] }, 'js')
	const processor = loadProcessor(files, 48000, {
		scale: g => {
			calls++
			return g * 2
		}
	})
	const input = Float32Array.of(1, 2)
	processor.instance.g = 2
	assert.deepEqual(render(processor, input, [2]), Float32Array.of(-4, -8))
	processor.instance.h = 1
	assert.deepEqual(render(processor, input, [2]), Float32Array.of(16, 32))
	assert.equal(calls, 1)
})

test('a control condition runs once per change in either output order', () => {
	for (const outputs of ['gain, signal', 'signal, gain']) {
		const source = `y = select(x, g) {
			${outputs} = if (bool(positive(g))) {
				gain = g
				signal = x + 1.0
			} else {
				gain = -g
				signal = x - 1.0
			}
			y = signal * gain
		}`
		let calls = 0
		const files = compile({ entry: 'select', source, controls: ['g'] }, 'js')
		const processor = loadProcessor(files, 48000, {
			positive: g => {
				calls++
				return g > 0
			}
		})
		const input = Float32Array.of(1, 2, 3)

		processor.instance.g = 2
		assert.deepEqual(render(processor, input, [1, 2]), Float32Array.of(4, 6, 8))
		assert.equal(calls, 1)
		processor.instance.g = -3
		assert.deepEqual(render(processor, input, [3]), Float32Array.of(0, 3, 6))
		assert.equal(calls, 2)
	}
})

test('a zero-argument external runs once per reset', () => {
	let calls = 0
	const processor = compileProcessor('bias', 'y = bias(x) { y = x + offset(); }', {
		offset: () => ++calls
	})
	const input = Float32Array.of(1, 2, 3)

	assert.deepEqual(render(processor, input, [1, 2]), Float32Array.of(2, 3, 4))
	processor.instance.reset()
	assert.deepEqual(render(processor, input, [3]), Float32Array.of(3, 4, 5))
})

test('a delay and its input share the same call on reset', () => {
	let calls = 0
	const processor = compileProcessor('bias', `y = bias(x) {
		s = offset()
		y = x + s + delay1(s)
	}`, { offset: () => ++calls })
	const input = Float32Array.of(1, 2, 3)
	assert.deepEqual(render(processor, input, [1, 2]), Float32Array.of(3, 4, 5))
	processor.instance.reset()
	assert.deepEqual(render(processor, input, [3]), Float32Array.of(5, 6, 7))
	assert.equal(calls, 2)
})

test('reset and processing may select different calls in the same if', () => {
	const files = compile({
		entry: 'select', controls: ['g'], source: `y = select(x, g) {
			s = if (g > 0.0) { s = offset(); } else { s = offset(); }
			y = x + s + delay1(s)
		}`
	}, 'js')
	let calls = 0
	const processor = loadProcessor(files, 48000, { offset: () => ++calls })
	function run(g) {
		processor.instance.g = g
		return render(processor, Float32Array.of(0), [1])[0]
	}
	assert.equal(run(0), 2)
	assert.equal(calls, 1)
	assert.equal(run(1), 3)
	assert.equal(run(0), 3)
	assert.equal(calls, 2)
	processor.instance.reset()
	assert.equal(run(1), 7)
	assert.equal(calls, 4)
})

test('external calls with constant arguments stay out of C static initializers', () => {
	const source = 'y = amp(x) { y = x * factor(2.0); }'
	const [, code] = compile({ source, entry: 'amp', controls: [] }, 'C')
	assert.doesNotMatch(code.str, /static const .*factor\(/)
	assert.match(code.str, /amp_set_sample_rate\([^}]*factor\(2\.0f\)/)
})

test('an external without arguments is ready before control expressions use it', () => {
	const files = compile({
		entry: 'bias', source: 'y = bias(g) { y = g + 2.0 * offset(); }', controls: ['g']
	}, 'js')
	let calls = 0
	const processor = loadProcessor(files, 48000, { offset: () => ++calls })
	const output = new Float32Array(1)
	for (const g of [1, 2, 4]) {
		processor.instance.g = g
		processor.process([], [[output]], {})
		assert.equal(output[0], g + 2)
	}
	assert.equal(calls, 1)
})

test('both RC topologies follow the signed bilinear lowpass across buffers', () => {
	const input = Float32Array.from({ length: 2048 }, (_, i) => i < 1024 ? 1 : Math.sin(i * 0.17))
	for (const sampleRate of [44100, 48000, 96000]) {
		// Direct form for the reference polarity, H(s) = -1 / (1 + s RC).
		const b = 1 / (1 + 2 * sampleRate * 1000 * 1e-6)
		const expected = new Float64Array(input.length)
		expected[0] = -b * input[0]
		for (let i = 1; i < input.length; i++)
			expected[i] = (1 - 2 * b) * expected[i - 1] - b * (input[i] + input[i - 1])

		for (const circuit of [paperRC, reducedRC]) {
			const processor = createProcessor({ ...circuit, sampleRate })
			const output = render(processor, input, [1, 63, 960, 128, 896])
			for (let i = 0; i < input.length; i++)
				near(output[i], expected[i])
			processor.instance.reset()
			assert.deepEqual(render(processor, input, [input.length]), output)
		}
	}
})

test('examples generate every target', () => {
	for (const example of [...Object.values(examples), ...comparisons]) {
		for (const target of targets) {
			const files = compile(example, target)
			assert.ok(files.length > 0, `${example.entry} generated no ${target} files`)
			assert.ok(files.every(file => file.name && typeof file.str === 'string'))
		}
	}
})

test('example impulse responses are finite and match with optimizations disabled', () => {
	for (const example of impulseExamples) {
		const outputs = renderOutputs(createProcessor(example), impulse, example.outputs.length)
		const reference = createProcessor({ ...example, optimizations: false })
		assert.deepEqual(outputs, renderOutputs(reference, impulse, example.outputs.length), example.name)

		for (const output of outputs) {
			assert.ok(output.some(sample => sample !== 0), `${example.name} produced silence`)
			assert.ok(output.every(Number.isFinite), `${example.name} produced a non-finite sample`)
		}

		if (process.env.ZAMPOGNA_PLOT === '1') {
			const plotLength = 1024
			const series = outputs.map((data, index) => ({
				label: example.outputs[index],
				data: data.subarray(0, plotLength)
			}))
			if (example === rc) {
				series.push({
					label: 'reference',
					data: referenceImpulse(plotLength, example.sampleRate, example.initial.cutoff),
					color: '#e07a1f',
					reference: true
				})
			}
			writeImpulsePlot(example, series)
		}
	}
})

test('amplifiers start at unity and stereo balance moves smoothly', () => {
	const x = Float32Array.of(1, -0.5)
	assert.deepEqual(renderBlock(createProcessor(amp), [x])[0], x)
	const p = createProcessor(stereo)
	const y = Float32Array.of(0, 1)
	assert.deepEqual(renderBlock(p, [x, y], 2), [x, y])
	p.instance.position = 1
	const [l, r] = renderBlock(p, [[1], [1]], 2)
	near(l[0], 1 - 1 / (1 + 0.01 * sampleRate))
	assert.equal(r[0], 1)
})

test('saw antialiasing reduces the folded third harmonic', () => {
	const frequency = Math.cbrt((9000 - 20) / 10000)
	function folded(antialias) {
		const p = createProcessor({ ...saw, parameters: { frequency, antialias } })
		const y = new Float32Array(480)
		p.process([], [[y]], {})
		return magnitude(y, 21000)
	}
	assert.ok(folded(1) < 0.1 * folded(0))
})

test('Regalia stays flat at midpoint and peaks at 1 kHz across sample rates', () => {
	const silence = new Float32Array(impulse.length)
	for (const rate of [8000, 44100, 48000, 96000, 192000, 384000]) {
		const p = createProcessor({ ...regalia, entry: 'regalia_stereo', sampleRate: rate })
		const [peak, right] = renderBlock(p, [impulse, silence], 2)
		near(magnitude(peak, 1000, rate), 10)
		assert.deepEqual(right, silence)
		p.instance.peak = 0.5
		assert.deepEqual(renderBlock(p, [silence, impulse], 2), [silence, impulse])
	}
})

test('EQ3 product metadata follows the generated control order', () => {
	const { product } = require('../examples/tibia/eq3.json')
	const json = compile({ ...eq3, initial: {} }, 'tibia').at(-1)
	const generated = JSON.parse(json.str).product
	const controls = p => p.parameters.map(param => [param.id, param.defaultValue])
	assert.deepEqual(controls(product), controls(generated))
})

test('eq3 starts flat and smooths changes in linear output gain', () => {
	const processor = createProcessor({ ...eq3, initial: {} })
	const input = Float32Array.of(1, -0.5, 0.25)
	assert.deepEqual(render(processor, input, [3]), input)
	processor.instance.trim = 20 * Math.log10(2)
	const step = render(processor, Float32Array.of(1, 1), [1, 1])
	const a = 1 / (1 + 0.01 * sampleRate)
	assert.equal(step[0], Math.fround(1 + a))
	assert.equal(step[1], Math.fround(1 + a + a * (1 - a)))
})

test('RC and RL controls sweep the same analog cutoff across sample rates', () => {
	for (const rate of [44100, 48000, 96000]) {
		for (const [cutoff, hz] of [[0, 80], [0.5, 800], [1, 8000]]) {
			const digital = rate / Math.PI * Math.atan(Math.PI * hz / rate)
			for (const circuit of [rc, rcHigh, rl]) {
				const p = effect({ ...circuit, sampleRate: rate }, { cutoff })
				for (const h of renderBlock(p, [impulse], circuit.outputs.length))
					near(magnitude(h, digital, rate), Math.SQRT1_2)
			}
		}
	}
})

test('RL and parallel RLC outputs sum to the input', () => {
	for (const circuit of [rl, parallelRLC]) {
		const [a, b] = renderBlock(createProcessor(circuit), [impulse], 2)
		for (let i = 0; i < impulse.length; i++)
			near(a[i] + b[i], impulse[i])
	}
})

test('the WDF allpass preserves magnitude as cutoff changes', () => {
	for (const cutoff of [0, 0.5, 1]) {
		const [h] = renderBlock(createProcessor({ ...allpass, initial: { cutoff } }), [impulse])
		for (const hz of [0, 100, 1000, 10000, sampleRate / 2])
			near(magnitude(h, hz), 1)
	}
})

test('series RLC matches the three state-variable filter outputs', () => {
	const { frequency, q } = seriesRLC.initial
	const g = Math.PI * (0.005 + 0.195 * frequency)
	const k = 1 / (0.5 + 9.5 * q)
	const svf = createProcessor({
		file: 'lib/filters.crm', entry: 'svf_g', sampleRate,
		controls: ['g', 'k'], initial: { g, k }
	})
	const [lp, bp, hp] = renderBlock(svf, [impulse], 3)
	const [low, band, high] = renderBlock(createProcessor(seriesRLC), [impulse], 3)
	for (let i = 0; i < impulse.length; i++) {
		near(low[i], lp[i])
		near(band[i], k * bp[i])
		near(high[i], hp[i])
	}
})

test('RC lowpass has a stable and deterministic impulse response', () => {
	const input = new Float32Array(64)
	input[0] = 1

	const processor = createProcessor(rc)
	const complete = render(processor, input, [input.length])
	const expected = referenceImpulse(input.length, rc.sampleRate, rc.initial.cutoff)

	for (let i = 0; i < complete.length; i++) {
		assert.ok(Number.isFinite(complete[i]))
		assert.ok(Math.abs(complete[i] - expected[i]) < 1e-6, `sample ${i}`)
	}

	processor.instance.reset()
	assert.deepEqual(render(processor, input, [input.length]), complete)

	const split = render(createProcessor(rc), input, [7, 13, 44])
	assert.deepEqual(split, complete)
})

function effect(example, params, entry = example.entry) {
	return createProcessor({ ...example, entry, initial: { ...example.initial, ...params } })
}

test('the frozen phaser has two notches and doubles the signal at center', () => {
	const center = 1000
	const [h] = renderBlock(effect(phaser, { center, amount: 0 }), [impulse])
	const g = Math.tan(Math.PI * center / sampleRate)
	for (const angle of [Math.PI / 8, 3 * Math.PI / 8]) {
		const f = Math.atan(g * Math.tan(angle)) * sampleRate / Math.PI
		near(magnitude(h, f), 0)
	}
	near(magnitude(h, center), 2)
})

test('cabinet tone shifts the balance between the two resonances', () => {
	const [dark] = renderBlock(effect(cabinet, { tone: 0 }), [impulse])
	const [bright] = renderBlock(effect(cabinet, { tone: 100 }), [impulse])
	near(magnitude(bright, 0), 0)
	near(magnitude(bright, sampleRate / 2), 0)
	assert.ok(magnitude(dark, 100) > magnitude(bright, 100))
	assert.ok(magnitude(dark, 4000) < magnitude(bright, 4000))
})

test('filter cutoffs stay below Nyquist when the sample rate drops', () => {
	for (const [example, params, rate] of [
		[cabinet, { cutoff_high: 100 }, 12000],
		[equalizer, { hs_cutoff: 20000 }, 32000],
		[eq3, { treble: 6 }, 12000],
		[regalia, { high: 1 }, 8000]
	]) {
		const p = effect(example, params)
		renderBlock(p, [[0]])
		p.instance.setSampleRate(rate)
		const fresh = effect({ ...example, sampleRate: rate }, params)
		const [y] = renderBlock(p, [impulse])
		assert.ok(y.every(Number.isFinite), example.name)
		assert.deepEqual(y, renderBlock(fresh, [impulse])[0], example.name)
	}
})

test('three-band EQ uses octaves and opposite peak gains cancel', () => {
	const [h] = renderBlock(createProcessor(equalizer), [impulse])
	near(magnitude(h, 0), 10 ** (6 / 20))
	near(magnitude(h, sampleRate / 2), 10 ** (3 / 20))
	const flat = { ls_gain: 0, hs_gain: 0 }
	const [cut] = renderBlock(effect(equalizer, flat), [impulse])
	near(magnitude(cut, 1000), 10 ** (-6 / 20))
	const g = Math.tan(Math.PI * 1000 / sampleRate)
	near(magnitude(cut, Math.atan(g * Math.SQRT2) * sampleRate / Math.PI), 10 ** (-3 / 20))
	const [restored] = renderBlock(effect(equalizer, { ...flat, peak_gain: 6 }), [cut])
	for (let i = 0; i < impulse.length; i++)
		near(restored[i], impulse[i])
})

test('compressor and gate use the external key for gain and preserve input polarity', () => {
	const params = { threshold: 20 * Math.log10(0.25), ratio: 2, attack: 0, release: 0 }
	const x = [1, -1, -1, -1]
	const key = [0, -0.0625, 0.25, 1]
	const comp = effect(compressor, { ...params, gain: 0 }, 'fx_comp_sc')
	const gate = effect(noiseGate, params, 'fx_noise_gate_sc')
	assert.deepEqual(renderBlock(comp, [x, key])[0], Float32Array.of(1, -1, -1, -0.5))
	assert.deepEqual(renderBlock(gate, [x, key])[0], Float32Array.of(0, -0.25, -1, -1))
})

test('a 1:1 gate passes the input even with a silent sidechain', () => {
	const gate = effect(noiseGate, { ratio: 1 }, 'fx_noise_gate_sc')
	const x = Float32Array.of(1, -0.5)
	assert.deepEqual(renderBlock(gate, [x, [0, 0]])[0], x)
})

test('gate attack and release use 10–90% times in milliseconds', () => {
	const gate = effect(noiseGate, { threshold: 0, ratio: 2, attack: 10, release: 20 }, 'fx_noise_gate_sc')
	const n = sampleRate / 100
	const x = new Float32Array(n).fill(1)
	const [rise] = renderBlock(gate, [x, x])
	const [fall] = renderBlock(gate, [x, new Float32Array(n)])
	const decay = ms => (1 + Math.log(9) / (ms * 0.001 * sampleRate)) ** -n
	near(rise[n - 1], 1 - decay(10))
	near(fall[n - 1], rise[n - 1] * decay(20))
})

test('each guitar rig setting selects the corresponding pedal and optional cabinet', () => {
	const x = Float32Array.from({ length: 2048 }, (_, i) => 0.2 * Math.sin(0.13 * i))
	const pedals = [
		[drive, { drive: 65 }],
		[distortion, { distortion: 65 }],
		[fuzz, { fuzz: 65, volume: 58 }]
	]
	for (const [i, [pedal, params]] of pedals.entries()) {
		const [dry] = renderBlock(effect(pedal, params), [x])
		const [wet] = renderBlock(createProcessor(cabinet), [dry])
		for (const [enabled, expected] of [dry, wet].entries()) {
			const [y] = renderBlock(effect(rig, { pedal: i + 1, cabinet: enabled }), [x])
			for (let j = 0; j < y.length; j++) near(y[j], expected[j])
		}
	}
})

test('spring percussion starts on the first beat and rings at both pitches', () => {
	for (const rate of [44100, 48000, 96000]) {
		const p = createProcessor({ ...spring, sampleRate: rate })
		const y = new Float32Array(rate / 2)
		p.process([], [[y]], {})
		const first = y.subarray(0, rate / 3)
		const peak = samples => samples.reduce((m, s) => Math.max(m, Math.abs(s)), 0)
		assert.ok(peak(first) > 0.5)
		assert.ok(peak(first.subarray(rate / 4)) < 0.02)
		assert.ok(peak(y.subarray(rate / 3)) > 0.5)
		for (const hz of [250, 2.71 * 250])
			assert.ok(magnitude(first, hz, rate) > 5 * magnitude(first, hz + 60, rate))
	}
})

test('spring pitch changes take effect on the next hit', () => {
	const p = effect(spring, { pitch: 800 })
	const ref = effect(spring, { pitch: 800 })
	function run(processor, length) {
		const y = new Float32Array(length)
		processor.process([], [[y]], {})
		return y
	}
	const beat = sampleRate / spring.initial.rate
	run(p, 128)
	run(ref, 128)
	p.instance.pitch = 100
	// phase_gen advances before emitting its first sample.
	const tail = beat - 1 - 128
	assert.deepEqual(run(p, tail), run(ref, tail))
	const next = run(p, beat)
	assert.ok(magnitude(next, 100) > 5 * magnitude(next, 800))
})

test('wah peaks at the pedal frequency with a gain of nine', () => {
	for (const position of [0, 50, 100]) {
		const [h] = renderBlock(effect(wah, { wah: position }), [impulse])
		const fc = 400 + 1600 * (position / 100) ** 3
		assert.ok(Math.abs(magnitude(h, fc) - 9) < 0.001)
	}
})

test('pedal levels match the Brickworks modules on a 440 Hz sine', () => {
	const x = Float32Array.from({ length: sampleRate }, (_, i) => 0.2 * Math.sin(2 * Math.PI * 440 * i / sampleRate))
	for (const [pedal, rms] of [[drive, 0.14269], [distortion, 0.10763], [fuzz, 0.14420]]) {
		const [y] = renderBlock(createProcessor(pedal), [x])
		const tail = y.subarray(sampleRate / 2)
		const power = tail.reduce((sum, v) => sum + v * v, 0) / tail.length
		assert.ok(Math.abs(Math.sqrt(power) / rms - 1) < 0.01, pedal.name)
	}
})

test('analog circuits follow the published Octave models', () => {
	const sine = (hz, i) => Math.sin(2 * Math.PI * hz * i / sampleRate)
	const signal = f => Float32Array.from({ length: 1024 }, (_, i) => f(i))
	const chord = signal(i => 0.25 * sine(110, i) + 0.1 * sine(150, i) + 0.05 * sine(2401, i))
	const pair = signal(i => sine(110, i) + sine(150, i))
	const base = signal(i => 4.5 + 4.5 * sine(440, i))
	// Samples 31, 255 and 1023 with the principal Lambert W branch.
	for (const [circuit, x, expected] of [
		[inverting, chord, [-0.216107, 0.549845, -0.272571]],
		[nonInverting, chord, [-0.145162, -0.579755, 0.600738]],
		[clipper, pair, [0.724347, -0.748992, 0.758185]],
		[collector, base, [8.064416, 7.506456, 6.803738]]
	]) {
		const [y] = renderBlock(createProcessor(circuit), [x])
		for (const [j, i] of [31, 255, 1023].entries())
			assert.ok(Math.abs(y[i] - expected[j]) < 1e-5, circuit.name)
	}
})

test('Buchla gate follows buchla_lp_gate.m through CV pulses and releases', () => {
	const cv = new Float32Array(5120)
	cv.fill(6, 512, 1728)
	cv.fill(4, 3328, 3520)
	cv.fill(8, 4608)
	const x = Float32Array.from(cv, (_, i) => {
		const t = 2 * Math.PI * i / sampleRate
		return 0.5 * Math.sin(110 * t) + 0.3 * Math.sin(660 * t) + 0.1 * Math.sin(2401 * t)
	})
	for (const [params, expected] of [
		[{ nl: 0 }, [0.41546059, 0.05064793, -0.01474993, -0.03019056]],
		[{ nl: 1 }, [0.39259339, 0.02487554, -0.01465366, -0.02980045]],
		[{ fbnorm: 0, fb: 0.875 }, [0.36381609, 0.00200721, -0.01002521, -0.03002411]],
		[{ mode: 2 }, [-0.00115832, -0.00051960, 0.00051123, 0.00035225]],
		[{ mode: 3 }, [0.23341612, -0.09088846, 0.09831863, -0.07954104]]
	]) {
		const [y] = renderBlock(effect(lpg, params), [x, cv])
		for (const [j, i] of [639, 2111, 4095, 4831].entries())
			near(y[i], expected[j])
	}
})

test('the Buchla gate closes while both oscillators keep playing', () => {
	function tail(dry) {
		const y = new Float32Array(9600)
		effect(buchla, { dry }).process([], [[y]], {})
		const energy = x => x.reduce((sum, v) => sum + v * v, 0)
		return energy(y.subarray(8640)) / energy(y.subarray(960, 1920))
	}
	assert.ok(tail(0) < 0.01)
	assert.ok(tail(1) > 0.5)
})

test('control changes take effect and rendering is independent of buffer size', () => {
	const x = Float32Array.from({ length: 4096 }, (_, i) => 0.5 * Math.sin(0.15 * i))
	for (const [example, change] of [
		[tremolo, { enabled: 0 }],
		[rig, { pedal: 3 }],
		[autoWah, { sensitivity: 0 }],
		[clipCompare, { diodes: 0 }],
		[sidechain, { bpm: 160 }],
		[phaser, { center: 2000 }],
		[cabinet, { tone: 100 }],
		[equalizer, { peak_gain: 9 }],
		[compressor, { threshold: -6 }],
		[noiseGate, { threshold: -3 }],
		[drive, { drive: 0 }],
		[distortion, { tone: 0 }],
		[fuzz, { fuzz: 0 }],
		[wah, { wah: 100 }],
		[inverting, { dist: 0.1 }],
		[nonInverting, { dist: 0 }]
	]) {
		const { name } = example
		const p = createProcessor(example)
		const [before] = renderBlock(p, [x])
		Object.assign(p.instance, change)
		const [after] = renderBlock(p, [x])
		const reference = createProcessor(example)
		renderBlock(reference, [x])
		const [unchanged] = renderBlock(reference, [x])
		assert.ok(after.some((v, i) => Math.abs(v - unchanged[i]) > 0.01), name)
		assert.ok(after.every(Number.isFinite), name)
		Object.assign(p.instance, example.initial)
		p.instance.reset()
		assert.deepEqual(renderBlock(p, [x])[0], before, name)
		Object.assign(p.instance, change)
		assert.deepEqual(render(p, x, [73, x.length - 73]), after, name)
	}
})
