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
	const source = example.source ?? fs.readFileSync(path.join(__dirname, '..', example.file), 'utf8')
	const warn = console.warn
	console.warn = () => {}
	try {
		return zampogna.compile(null, false, source, example.entry, example.controls, example.initial ?? {}, target)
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

test('cycles report which schedule failed', () => {
	assert.throws(() => compileProcessor('loop', 'y = loop(x) { y = x + y; }'), /loop in scheduling/)
	assert.throws(() => compileProcessor('loop', 'y = loop() { y = delay1(y); }'), /loop in init scheduling/)
	assert.throws(() => compileProcessor('loop', 'y = loop(x) { y = loop(x); }'), /Recursive block/)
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
