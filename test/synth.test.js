const test = require('node:test')
const assert = require('node:assert/strict')
const examples = require('../examples')
const { createProcessor, renderBlock, near, magnitude } = require('./processor')

const sampleRate = 48000
const synths = [examples.synth_simple, examples.synth_mono]

function block(file, entry, initial) {
	return { file, entry, initial, controls: Object.keys(initial), sampleRate }
}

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
	const p = createProcessor(block(examples.synth_mono.file, 'vcf_frequency', {
		note: 60, tracking: 1, cutoff: 100, contour: 100, depth: 0, mod: 0
	}))
	const [a] = renderBlock(p, [new Float32Array(13)])
	const [b] = renderBlock(p, [new Float32Array(36).fill(1)])
	assert.ok(a.every(f => f === 100))
	assert.ok(b.subarray(0, 35).every(f => f === 100))
	assert.equal(b[35], 20000)
})

for (const synth of synths) {
	test(synth.entry + ' follows note and gate', () => {
		const p = createProcessor(synth)
		assert.ok(play(p, 128).every(x => x === 0))
		for (const [note, hz] of [[69, 440], [81, 880]]) {
			play(p, 256, { note, gate: 1 })
			const y = play(p, 4800)
			// Square and saw fundamentals at 50% volume (cubic gain).
			const expected = (synth === examples.synth_simple ? 4 : 2) / Math.PI * 0.5 ** 3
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
	for (const patch of [examples.simple_lead, examples.mono_bass]) {
		const p = createProcessor({ ...patch, initial: { ...patch.initial, gate: 0.5 } })
		assert.ok(play(p, 128).every(x => x === 0))
		p.instance.reset()
		const whole = play(p, 4096, { gate: 1 })
		assert.ok(whole.every(Number.isFinite) && whole.some(x => Math.abs(x) > 0.05))
		p.instance.reset()
		assert.deepEqual(play(p, 79), whole.subarray(0, 79))
		assert.deepEqual(play(p, 4096 - 79), whole.subarray(79))
	}
})
