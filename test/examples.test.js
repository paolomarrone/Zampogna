const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const zampogna = require('../src/zampogna')

const targets = ['C', 'cpp', 'VST2', 'yaaaeapa', 'MATLAB', 'js', 'd']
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

const examples = [{
	name: 'lp_wdf',
	file: 'examples/lp_wdf/lp_wdf.crm',
	entry: 'lp_filter',
	controls: ['cutoff'],
	sampleRate: 48000,
	parameters: { cutoff: 0.5 },
	outputs: ['low']
}, {
	name: 'wdf_rc_highpass',
	file: 'examples/wdf_rc_highpass/rc_highpass.crm',
	entry: 'rc_highpass',
	controls: ['cutoff'],
	sampleRate: 48000,
	parameters: { cutoff: 0.5 },
	outputs: ['high']
}, {
	name: 'wdf_rl_split',
	file: 'examples/wdf_rl_split/rl_split.crm',
	entry: 'rl_split',
	controls: ['cutoff'],
	sampleRate: 48000,
	parameters: { cutoff: 0.5 },
	outputs: ['low', 'high']
}, {
	name: 'wdf_series_rlc',
	file: 'examples/wdf_series_rlc/series_rlc.crm',
	entry: 'series_rlc',
	controls: ['frequency', 'q'],
	sampleRate: 48000,
	parameters: { frequency: 0.35, q: 0.5 },
	outputs: ['low', 'band', 'high']
}, {
	name: 'wdf_parallel_rlc',
	file: 'examples/wdf_parallel_rlc/parallel_rlc.crm',
	entry: 'parallel_rlc',
	controls: ['frequency', 'q'],
	sampleRate: 48000,
	parameters: { frequency: 0.35, q: 0.5 },
	outputs: ['band', 'notch']
}, {
	name: 'wdf_allpass',
	file: 'examples/wdf_allpass/allpass.crm',
	entry: 'wdf_allpass',
	controls: ['cutoff'],
	sampleRate: 48000,
	parameters: { cutoff: 0.5 },
	outputs: ['allpass']
}, {
	name: 'wdf_lc_ladder',
	file: 'examples/wdf_lc_ladder/lc_ladder.crm',
	entry: 'lc_ladder',
	controls: ['cutoff'],
	sampleRate: 48000,
	parameters: { cutoff: 0.35 },
	outputs: ['low']
}, {
	name: 'wdf_guitar_pickup',
	file: 'examples/wdf_guitar_pickup/guitar_pickup.crm',
	entry: 'guitar_pickup',
	controls: ['tone'],
	sampleRate: 48000,
	parameters: { tone: 0.5 },
	outputs: ['output']
}, {
	name: 'wdf_mass_spring_damper',
	file: 'examples/wdf_mass_spring_damper/mass_spring_damper.crm',
	entry: 'mass_spring_damper',
	controls: ['frequency', 'damping'],
	sampleRate: 48000,
	parameters: { frequency: 0.2, damping: 0.3 },
	outputs: ['position']
}, {
	name: 'wdf_comp_rc_lowpass',
	file: 'examples/wdf_comp/crm/rc_lowpass/rc_lowpass.crm',
	entry: 'paper_rc_lowpass',
	controls: [],
	sampleRate: 48000,
	parameters: {},
	outputs: ['low']
}, {
	name: 'wdf_comp_preamp_eq',
	file: 'examples/wdf_comp/crm/preamp_eq/preamp_eq.crm',
	entry: 'paper_preamp_eq',
	controls: [],
	sampleRate: 48000,
	parameters: {},
	outputs: ['output']
}, {
	name: 'wdf_comp_diode_clipper',
	file: 'examples/wdf_comp/crm/diode_clipper/diode_clipper.crm',
	entry: 'paper_diode_clipper',
	controls: [],
	sampleRate: 48000,
	parameters: {},
	externals: {
		wdf_log: Math.log,
		wdf_sign: Math.sign,
		wdf_omega4: omega4
	},
	outputs: ['output']
}, {
	name: 'wdf_comp_baxandall_eq',
	file: 'examples/wdf_comp/crm/baxandall_eq/baxandall_eq.crm',
	entry: 'paper_baxandall_eq',
	controls: ['bass', 'treble'],
	sampleRate: 48000,
	parameters: { bass: 0.5, treble: 0.5 },
	externals: {
		baxandall_scattering: index => baxandallMidpointMatrix48k[index]
	},
	outputs: ['output']
}]

function compile(example, target) {
	const filename = example.file && path.join(__dirname, '..', example.file)
	const source = example.source ?? fs.readFileSync(filename, 'utf8')
	const warn = console.warn
	console.warn = () => {}
	try {
		return zampogna.compile(null, false, source, example.entry, example.controls, example.initial ?? {}, target, { filename })
	}
	finally {
		console.warn = warn
	}
}

function loadProcessor(files, sampleRate, externals = {}) {
	const source = files.find(file => file.name === 'processor.js')
	let Processor

	class AudioWorkletProcessor {
		constructor() {
			this.port = {}
		}
	}

	vm.runInNewContext(source.str, {
		AudioWorkletProcessor,
		sampleRate,
		...externals,
		registerProcessor: (name, implementation) => {
			Processor = implementation
		}
	})

	return new Processor()
}

function createProcessor(example) {
	const processor = loadProcessor(compile(example, 'js'), example.sampleRate, example.externals)
	for (const [name, value] of Object.entries(example.parameters))
		processor.instance[name] = value
	return processor
}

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
	const outputs = Array.from({ length: outputCount }, () => new Float32Array(input.length))
	processor.process([[input]], [outputs], {})
	return outputs
}

test('a block resolves names where it was defined, including nested blocks', () => {
	const processor = compileProcessor('main', `k = 2
		y = times(x) { y = x * k; }
		y = outer(x) {
			k = 3
			y = inner(x) { y = times(x) + k; }
			y = caller(x) {
				k = 4
				y = inner(x) + k
			}
			y = caller(x)
		}
		y = main(x) { y = outer(x); }
	`)
	assert.deepEqual(render(processor, Float32Array.of(1, 2), [2]), Float32Array.of(9, 11))
})

test('global and local assignments can discard different block outputs', () => {
	const processor = compileProcessor('main', `_, k = pair(3)
		a, b = pair(x) { a = x + 1; b = 2 * x; }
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
		k = 2
	}`)
	assert.deepEqual(render(processor, Float32Array.of(3, 4), [2]), Float32Array.of(2, 6))
	assert.throws(() => compileProcessor('main', 'k = 2; y = main(x) { @k = 1; y = k * x; }'),
		/initial value of undefined: k/)
})

test('a scalar expression cannot fill multiple outputs', () => {
	for (const rhs of ['x', 'x + 1', 'external(x)'])
		assert.throws(() => compileProcessor('main', `y = main(x) { y, _ = ${rhs}; }`), /one output/i)
})

test('blocks and values have distinct uses within a scope', () => {
	const source = stmt => `y = main(x) { t = twice(v) { t = 2 * v; }; ${stmt}; y = twice(x); }`
	assert.throws(() => compileProcessor('main', source('twice = x')), /assigned twice.*twice/)
	assert.throws(() => compileProcessor('main', source('@twice = 1')), /initial value.*block.*twice/)
	assert.throws(() => compileProcessor('main', source('t = x()')), /x is not callable/)
})

test('a block cannot redefine the built-in delay', () => {
	assert.throws(() => compileProcessor('main', `y = delay1(x) { y = 2 * x; }
		y = main(x) { y = delay1(x); }`), /delay1 is a reserved keyword/)
})

test('a generated block suffix cannot shadow a caller variable', () => {
	const processor = compileProcessor('caller', `y = twice(x) {
		t = x + 1
		y = t + t
	}
	y = caller(x) {
		t_2 = 2 * x
		y = t_2 + twice(t_2)
	}`)
	assert.deepEqual(render(processor, Float32Array.of(1, 2), [2]), Float32Array.of(8, 14))
})

test('audio input names can overlap generated arguments', () => {
	const processor = compileProcessor('gain', 'y = gain(nSamples) { y = nSamples * 2; }')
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

test('long chains compile without exhausting the call stack', () => {
	const n = 2000
	const steps = Array.from({ length: n }, (_, i) => `v${i + 1} = v${i} + 1;`)
	const source = `y = chain(x) { v0 = x; ${steps.join('\n')} y = v${n}; }`
	const processor = compileProcessor('chain', source)
	assert.deepEqual(render(processor, Float32Array.of(1, 2), [2]), Float32Array.of(n + 1, n + 2))
})

test('cycles report which schedule failed', () => {
	assert.throws(() => compileProcessor('loop', 'y = loop(x) { y = x + y; }'), /loop in scheduling/)
	assert.throws(() => compileProcessor('loop', 'y = loop() { y = delay1(y); }'), /loop in init scheduling/)
	assert.throws(() => compileProcessor('loop', 'y = loop(x) { y = loop(x); }'), /Recursive block/)
})

test('expanded blocks share expressions through aliases and keep output names', () => {
	const source = `y = square(t) { y = t * t; }
		a, b = pair(x) {
			a = square(x + 3)
			s = x + 3
			b = s * (x + 3)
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
		a = diff(x, 2)
		b = diff(2, x)
		c = sum(x, 2)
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
		y = if (x > 0) {
			y = if (x > 1) { y = f(x) + f(x); } else { y = f(x); }
		} else { y = 0; }
	}`, { f: x => { calls.push(x); return x } })
	assert.deepEqual(render(processor, Float32Array.of(-1, 1, 2), [3]), Float32Array.of(0, 1, 4))
	assert.deepEqual(calls, [1, 2])
})

test('sharing a next value preserves independent delay initializers and reset calls', () => {
	let calls = 0
	const processor = compileProcessor('pair', `a, b = pair(x) {
		s = x + 1
		t = x + 1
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
		b = 2 * x
		@a = seed
		@b = seed
		seed = x + 3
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
	const processor = compileProcessor('logic', `a, b, c = logic(x) {
		a = x && 2
		b = x || 0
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
	const files = compile({ entry: 'source', source: 'y = source(g) { y = 1 + g; }', controls: ['g'] }, 'js')
	const processor = loadProcessor(files, 48000)
	processor.port.onmessage({ data: { type: 'paramChange', id: 'g', value: '0.5' } })
	const output = new Float32Array(3)
	processor.process([], [[output]], {})
	assert.deepEqual(output, Float32Array.of(1.5, 1.5, 1.5))
	assert.doesNotMatch(files[0].str, /getUserMedia/)
})

function referenceImpulse(length, sampleRate, cutoff) {
	const capacitance = 1e-6
	const frequency = (0.1 + 0.3 * cutoff) * sampleRate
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
	const colors = ['#1769aa', '#2e7d32', '#8e24aa', '#d84315']
	const values = series.flatMap(item => Array.from(item.data))
	const minimum = Math.min(0, ...values)
	const maximum = Math.max(0, ...values)
	const range = maximum - minimum || 1
	const length = series[0].data.length
	const x = index => padding + index * (width - 2 * padding) / (length - 1)
	const y = value => padding + (maximum - value) * (height - 2 * padding) / range
	const points = data => Array.from(data, (value, index) => `${x(index)},${y(value)}`).join(' ')
	const parameters = Object.entries(example.parameters).map(([name, value]) => `${name} ${value}`).join(', ')
	const parameterLabel = parameters ? `, ${parameters}` : ''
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
<text x="${padding}" y="25" font-family="sans-serif" font-size="18">${example.name} impulse response — ${example.sampleRate} Hz${parameterLabel}</text>
<line x1="${padding}" y1="${y(0)}" x2="${width - padding}" y2="${y(0)}" stroke="#777"/>
<line x1="${padding}" y1="${padding}" x2="${padding}" y2="${height - padding}" stroke="#777"/>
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
		@a = 0
		@b = 0
		y = a
	}`)
	const input = Float32Array.of(1, 0, 0, 0)

	assert.deepEqual(render(processor, input, [4]), Float32Array.of(1, 0, 0.5, 0))
})

test('delays keep the two outputs of an if independent', () => {
	const processor = compileProcessor('split', `y, z = split(x) {
		a, b = if (x > 0) {
			a = x
			b = 2 * x
		} else {
			a = 3 * x
			b = 4 * x
		}
		@a = 5
		@b = 7
		y = delay1(a)
		z = delay1(delay1(b))
	}`)
	const [y, z] = renderOutputs(processor, Float32Array.of(1, -2, 3, -4), 2)

	assert.deepEqual(y, Float32Array.of(5, 1, -6, 3))
	assert.deepEqual(z, Float32Array.of(7, 7, 2, -8))
})

test('pruning a middle if output preserves both arms and local delay updates', () => {
	const processor = compileProcessor('split', `a, b = split(x) {
		a, unused, b = if (x > 0) {
			a = x
			unused = dropped(x)
			b = delay1(x)
		} else {
			a = -x
			unused = dropped(-x)
			b = 2 * delay1(x)
		}
	}`)
	const [a, b] = renderOutputs(processor, Float32Array.of(1, -2, 3, -4), 2)
	assert.deepEqual(a, Float32Array.of(1, 2, 3, 4))
	assert.deepEqual(b, Float32Array.of(0, 0, 1, -4))
})

test('a branch advances its own delays only while active', () => {
	const processor = compileProcessor('hold', `y = hold(x) {
		y = if (x > 0) {
			s = x
			@s = 3
			y = delay1(s)
		} else {
			y = 0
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
			a, b, c, d = if (x > 0) {
				t = x
				a = p
				b = delay1(x)
				c = delay1(t)
				d = previous(x)
			} else {
				a = 0
				b = 0
				c = 0
				d = 0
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
		y = if (x > 0) {
			y = if (x < 4) { y = delay1(delay1(x)); } else { y = delay1(x); }
		} else { y = 0; }
	}`)
	const input = Float32Array.of(1, -2, 3, 4, 2, -1, 5, 1)
	assert.deepEqual(render(processor, input, [2, 3, 3]), Float32Array.of(0, 0, 0, 0, 1, 0, 4, 3))
})

test('a delay can capture feedback computed outside its branch', () => {
	const processor = compileProcessor('capture', `y, t = capture(x) {
		y = if (x > 0) { y = delay1(t) + 1; } else { y = 0; }
		t = 2 * y
		@t = 0
	}`)
	const [y, t] = renderOutputs(processor, Float32Array.of(1, -1, 1, 1), 2)
	assert.deepEqual(y, Float32Array.of(1, 0, 3, 7))
	assert.deepEqual(t, Float32Array.of(2, 0, 6, 14))
})

test('normalizing an if preserves the history of a separate conditional', () => {
	const processor = compileProcessor('splitState', `a, b = splitState(x) {
		a, b = if (x > 0) { a = x; b = t; } else { a = 0; b = 0; }
		t = if (x != 0) { t = a + delay1(x); } else { t = 0; }
	}`)
	// The second if saves -2 even though the first ignores t, and keeps -2 when x is zero.
	const [, b] = renderOutputs(processor, Float32Array.of(1, -2, 0, 3), 2)
	assert.deepEqual(b, Float32Array.of(1, 0, 0, 1))
})

test('a branch can save a value computed from its own output', () => {
	let calls = 0
	const processor = compileProcessor('late', `y = late(x) {
		y = if (positive(x)) {
			s = z + z
			@s = 1
			y = delay1(s)
		} else {
			y = 0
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
	const source = 'y = choose(x) { y = if (x > 0) { y = x; } else { y = -x; }; }'
	const [header, code] = compile({ entry: 'choose', source, controls: [] }, 'C')
	assert.doesNotMatch(header.str, /float y;/)
	assert.match(code.str, /float y;\s+if \(/)
	assert.doesNotMatch(code.str, /instance->y\b/)
})

test('a local if output can be named i without shadowing the loop index', () => {
	const processor = compileProcessor('absolute', `y = absolute(x) {
		i = if (x > 0) { i = x; } else { i = -x; }
		y = i
	}`)
	assert.deepEqual(render(processor, Float32Array.of(2, -3), [2]), Float32Array.of(2, 3))
})

test('normalized feedback takes the matching value from each branch', () => {
	const processor = createProcessor({
		file: 'examples/ifelseNormalize/ifelse.crm',
		entry: 'test',
		controls: [],
		parameters: {},
		sampleRate: 48000
	})
	const input = Float32Array.of(1, 2, -1, -2, 3, 4)
	assert.deepEqual(render(processor, input, [3, 3]), Float32Array.of(0, 1, 0, -2, -2, 1))
})

test('decimator keeps its outer state across bypass and inner branches', () => {
	const processor = createProcessor({
		file: 'examples/decimator/decimator.crm',
		entry: 'decimator',
		controls: ['bypass'],
		parameters: { bypass: 1 },
		sampleRate: 48000
	})
	function run(bypass, ...samples) {
		processor.instance.bypass = bypass
		return Array.from(render(processor, Float32Array.from(samples), [samples.length]))
	}

	assert.deepEqual(run(1, 9), [9])
	assert.deepEqual(run(0, 1, 2, 3), [1, 1, 3])
	assert.deepEqual(run(1, 8, 7), [8, 7])
	assert.deepEqual(run(0, 4, 5), [3, 5])
})

test('delay initialization evaluates both constant and input-dependent ifs', () => {
	const processor = compileProcessor('initial', `y = initial(x) {
		k = if (1) { k = 2; } else { k = 3; }
		z = if (x > 0) { z = x; } else { z = k; }
		y = delay1(z)
	}`)
	const input = Float32Array.of(1, -1, 3)
	assert.deepEqual(render(processor, input, [1, 2]), Float32Array.of(2, 1, 2))
})

test('reset initializes a local delay even when its branch starts inactive', () => {
	let calls = 0
	const processor = compileProcessor('seeded', `a, b = seeded(x) {
		a = if (x > 0) {
			start = if (x > 2) { start = unused(); } else { start = seed(); }
			t = delay1(t) + 1
			@t = start
			a = t
		} else { a = 0; }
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
		a, b = if (x > 0) { a = x; b = t; } else { a = 1 - x; b = 2 * t; }
		t = a + 1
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
		a = if (h > 0) { a = k * k; } else { a = -k; }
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
			${outputs} = if (positive(g)) {
				gain = g
				signal = x + 1
			} else {
				gain = -g
				signal = x - 1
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
			s = if (g > 0) { s = offset(); } else { s = offset(); }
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
	const source = 'y = amp(x) { y = x * factor(2); }'
	const [, code] = compile({ source, entry: 'amp', controls: [] }, 'C')
	assert.doesNotMatch(code.str, /static const .*factor\(/)
	assert.match(code.str, /amp_set_sample_rate\([^}]*factor\(2\.0f\)/)
})

test('an external without arguments is ready before control expressions use it', () => {
	const files = compile({
		entry: 'bias', source: 'y = bias(g) { y = g + 2 * offset(); }', controls: ['g']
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

test('examples generate every target', () => {
	for (const example of examples) {
		for (const target of targets) {
			const files = compile(example, target)
			assert.ok(files.length > 0, `${example.name} generated no ${target} files`)
			assert.ok(files.every(file => file.name && typeof file.str === 'string'))
		}
	}
})

test('examples produce finite impulse responses', () => {
	for (const example of examples) {
		const input = new Float32Array(4096)
		input[0] = 1
		const outputs = renderOutputs(createProcessor(example), input, example.outputs.length)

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
			if (example.name === 'lp_wdf') {
				series.push({
					label: 'reference',
					data: referenceImpulse(plotLength, example.sampleRate, example.parameters.cutoff),
					color: '#e07a1f',
					reference: true
				})
			}
			writeImpulsePlot(example, series)
		}
	}
})

test('lp_wdf has a stable and deterministic impulse response', () => {
	const example = examples[0]
	const input = new Float32Array(64)
	input[0] = 1

	const processor = createProcessor(example)
	const complete = render(processor, input, [input.length])
	const expected = referenceImpulse(input.length, example.sampleRate, example.parameters.cutoff)

	for (let i = 0; i < complete.length; i++) {
		assert.ok(Number.isFinite(complete[i]))
		assert.ok(Math.abs(complete[i] - expected[i]) < 1e-6, `sample ${i}`)
	}

	processor.instance.reset()
	assert.deepEqual(render(processor, input, [input.length]), complete)

	const split = render(createProcessor(example), input, [7, 13, 44])
	assert.deepEqual(split, complete)
})
