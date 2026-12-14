const test = require('node:test')
const assert = require('node:assert/strict')
const { targets } = require('../src/zampogna')
const { compile, createProcessor, renderBlock, near, magnitude } = require('./processor')

const sampleRate = 48000
const simple = 'examples/brickworks/synth_simple/synth_simple.crm'
const mono = 'examples/brickworks/synth_mono/synth_mono.crm'

function block(file, entry, initial) {
	return { file, entry, initial, controls: Object.keys(initial), sampleRate }
}

const synths = [
	block(simple, 'synth_simple', {
		note: 69, gate: 0, volume: 50, master_tune: 440, portamento: 0, pulse_width: 50,
		cutoff: 20000, resonance: 0, attack: 2, decay: 2, sustain: 100, release: 2
	}),
	block(mono, 'synth_mono', {
		note: 69, gate: 0, pitch_bend: 0, mod_wheel: 0,
		volume: 50, master_tune: 440, portamento: 0, mod_mix: 0,
		vco1_mod: 0, vco1_coarse: 0, vco1_fine: 0, vco1_wave: 1, vco1_pw: 50, vco1_level: 100,
		vco2_mod: 0, vco2_coarse: 0, vco2_fine: 0, vco2_wave: 1, vco2_pw: 50, vco2_level: 0,
		vco3_kbd_ctrl: 1, vco3_coarse: 0, vco3_fine: 0, vco3_wave: 1, vco3_pw: 50, vco3_level: 0,
		noise_color: 1, noise_level: 0, vcf_mod: 0, vcf_kbd_ctrl: 1,
		vcf_cutoff: 20000, vcf_resonance: 0, vcf_contour: 0,
		vcf_attack: 0, vcf_decay: 0, vcf_sustain: 100, vcf_release: 0,
		vca_attack: 2, vca_decay: 2, vca_sustain: 100, vca_release: 2, a440: 0
	})
]

function play(p, n, params = {}) {
	Object.assign(p.instance, params)
	const out = new Float32Array(n)
	p.process([], [[out]], {})
	return out
}

test('ADSR can release during attack and retrigger from the current level', () => {
	const t = 4 / sampleRate
	const p = createProcessor(block('lib/env.crm', 'adsr', { attack: t, decay: t, sustain: 0.5, release: t }))
	const run = gate => Array.from(renderBlock(p, [gate])[0])
	assert.deepEqual(run([1, 1, 0]), [0.25, 0.5, 0.375])
	assert.deepEqual(run([1, 1, 1]), [0.625, 0.875, 1])
	assert.deepEqual(run([1, 1, 1, 1, 1]), [0.875, 0.75, 0.625, 0.5, 0.5])
	assert.deepEqual(run([0, 0, 0, 0, 0]), [0.375, 0.25, 0.125, 0, 0])
})

test('zero envelope times reach each target in one sample', () => {
	const p = createProcessor(block('lib/env.crm', 'adsr', { attack: 0, decay: 0, sustain: 0.25, release: 0 }))
	const [y] = renderBlock(p, [[1, 1, 1, 0, 1, 0]])
	assert.deepEqual(y, Float32Array.of(1, 0.25, 0.25, 0, 1, 0))
})

test('ADSR reaches sustain even when individual decay steps round away', () => {
	const p = createProcessor(block('lib/env.crm', 'adsr', {
		attack: 0, decay: 1, sustain: 1 - 1e-12, release: 1
	}))
	renderBlock(p, [new Float32Array(sampleRate + 1).fill(1)])
	// In sustain, changes follow the 50 ms smoother instead of the decay slope.
	p.instance.sustain = 0
	const [y] = renderBlock(p, [[1]])
	near(y[0], 1 - 1 / (1 + 0.05 * sampleRate))
})

test('bandlimited oscillators suppress the folded third harmonic at 9 kHz', () => {
	const phase = Float32Array.from({ length: 16 }, (_, i) => (i * 3 / 16) % 1)
	for (const [entry, params] of [
		['osc_saw', {}], ['osc_pulse', { width: 0.5 }], ['osc_tri', { slope: 0.5 }]
	]) {
		const p = createProcessor(block('lib/osc.crm', entry, { step: 3 / 16, ...params }))
		const [y] = renderBlock(p, [phase])
		const fundamental = magnitude(y, 9000)
		assert.ok(fundamental > 4, entry)
		assert.ok(magnitude(y, 21000) < 0.05 * fundamental, entry)
		near(magnitude(y, 0), 0)
	}
})

test('pulse width endpoints are constant even at a stopped phase', () => {
	const p = createProcessor(block('lib/osc.crm', 'osc_pulse', { width: 0, step: 0 }))
	const phase = [0, 0.25, 0.5, 0.75]
	for (const step of [0, 0.125, 0.5]) {
		p.instance.step = step
		for (const width of [0, 1]) {
			p.instance.width = width
			const [y] = renderBlock(p, [phase])
			for (const sample of y)
				near(sample, 2 * width - 1)
		}
	}
})

test('white noise fills the bipolar range and repeats on reset', () => {
	const p = createProcessor(block('lib/noise.crm', 'white_noise', {}))
	const y = play(p, 8192)
	assert.ok(y.every(v => v >= -1 && v <= 1))
	assert.ok(Math.abs(y.reduce((s, v) => s + v, 0) / y.length) < 0.02)
	assert.ok(Math.abs(y.reduce((s, v) => s + v * v, 0) / y.length - 1 / 3) < 0.02)
	p.instance.reset()
	assert.deepEqual(play(p, y.length), y)
})

test('filter modulation samples the current envelope every millisecond', () => {
	const p = createProcessor(block(mono, 'vcf_frequency', {
		note: 60, tracking: 1, cutoff: 100, contour: 100, depth: 0, mod: 0
	}))
	const [a] = renderBlock(p, [new Float32Array(13)])
	const [b] = renderBlock(p, [new Float32Array(36).fill(1)])
	assert.ok(a.every(f => f === 100))
	assert.ok(b.subarray(0, 35).every(f => f === 100))
	assert.equal(b[35], 20000)
})

for (const synth of synths) {
	test(synth.entry + ' generates every target and follows note and gate', () => {
		for (const target of targets)
			assert.ok(compile(synth, target).length)
		const p = createProcessor(synth)
		assert.ok(play(p, 128).every(x => x === 0))
		for (const [note, hz] of [[69, 440], [81, 880]]) {
			play(p, 256, { note, gate: 1 })
			const y = play(p, 4800)
			// Square and saw fundamentals at 50% volume (cubic gain).
			const expected = (synth.file === simple ? 4 : 2) / Math.PI * 0.5 ** 3
			assert.ok(Math.abs(2 * magnitude(y, hz) / y.length - expected) < 0.001)
			near(magnitude(y, hz / 2), 0)
		}
		const tail = play(p, 128, { gate: 0 })
		assert.ok(tail[0] !== 0)
		assert.ok(tail.subarray(97).every(x => x === 0))
	})
}

test('a single pulse in synth_mono matches synth_simple across legato and release', () => {
	const [lead, bass] = synths.map(createProcessor)
	bass.instance.vco1_wave = 2
	for (const params of [{ note: 60, gate: 1 }, { note: 67, portamento: 20 }, { gate: 0 }]) {
		const a = play(lead, 1024, params)
		const b = play(bass, 1024, params)
		assert.ok(a.every((sample, i) => sample === b[i]))
	}
})

test('the browser patches reset and play the same across buffer boundaries', () => {
	for (const patch of [
		block(simple, 'simple_lead', { key: 0.5, gate: 0.5, tone: 0.5 }),
		block(mono, 'mono_bass', { key: 0.5, gate: 0.5, tone: 0.5, wheel: 0.5 })
	]) {
		const p = createProcessor(patch)
		assert.ok(play(p, 128).every(x => x === 0))
		p.instance.reset()
		const whole = play(p, 4096, { gate: 1 })
		assert.ok(whole.every(Number.isFinite) && whole.some(x => Math.abs(x) > 0.05))
		p.instance.reset()
		assert.deepEqual(play(p, 79), whole.subarray(0, 79))
		assert.deepEqual(play(p, 4096 - 79), whole.subarray(79))
	}
})
