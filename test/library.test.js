const test = require('node:test')
const assert = require('node:assert/strict')
const { compile, createProcessor, renderBlock, near, magnitude } = require('./processor')

const sampleRate = 48000
const fc = 3000
const q = 1.25
const impulse = new Float32Array(2048)
impulse[0] = 1

function block(group, entry, parameters) {
	return createProcessor({
		file: 'lib/' + group + '.crm', entry, parameters,
		controls: Object.keys(parameters), sampleRate
	})
}

test('one-pole smoothing and envelope tracking use separate rise and fall times', () => {
	const tau = 1 / sampleRate
	const x = [[1, 1, 0]]
	const smooth = block('control', 'one_pole', { tau })
	const asym = block('control', 'one_pole_asym', { up: tau, down: 3 * tau })
	const env = block('control', 'env_follow', { attack: tau, release: 3 * tau })
	assert.deepEqual(renderBlock(smooth, x)[0], Float32Array.of(0.5, 0.75, 0.375))
	assert.deepEqual(renderBlock(asym, x)[0], Float32Array.of(0.5, 0.75, 0.5625))
	assert.deepEqual(renderBlock(env, [[-1, 1, 0]])[0], Float32Array.of(0.5, 0.75, 0.5625))
})

test('zero time passes through quiet samples and updates the smoother state', () => {
	const x = Float32Array.of(1, 1e-18)
	const smooth = block('control', 'one_pole', { tau: 0 })
	const env = block('control', 'env_follow', { attack: 0, release: 0 })
	assert.deepEqual(renderBlock(smooth, [x])[0], x)
	assert.deepEqual(renderBlock(env, [x])[0], x)
	smooth.instance.tau = 1 / sampleRate
	assert.equal(renderBlock(smooth, [[0]])[0][0], x[1] / 2)
})

test('slew limits are in units per second and follow sample rate changes', () => {
	const limiter = block('control', 'slew_lim', { up: sampleRate / 2, down: sampleRate / 4 })
	assert.deepEqual(renderBlock(limiter, [[1, 1, 0]])[0], Float32Array.of(0.5, 1, 0.75))
	limiter.instance.setSampleRate(2 * sampleRate)
	assert.deepEqual(renderBlock(limiter, [[0, 0.75]])[0], Float32Array.of(0.625, 0.75))
})

test('mixing uses linear gain and a quadratic pan law', () => {
	const gain = block('mix', 'gain', { level: 0.5 })
	const mix = block('mix', 'dry_wet', { mix: 0.25 })
	const balance = block('mix', 'balance', { position: -0.75 })
	const pan = block('mix', 'pan', { position: 0 })
	assert.equal(renderBlock(gain, [[2]])[0][0], 1)
	assert.equal(renderBlock(mix, [[1], [-1]])[0][0], 0.5)
	const quiet = Float32Array.of(1e-18)
	mix.instance.mix = 1
	assert.deepEqual(renderBlock(mix, [[1], quiet])[0], quiet)
	mix.instance.mix = 0
	assert.deepEqual(renderBlock(mix, [quiet, [1]])[0], quiet)
	assert.deepEqual(renderBlock(balance, [[1], [2]], 2), [Float32Array.of(1), Float32Array.of(0.5)])
	for (const position of [-1, -0.5, 0, 0.5, 1]) {
		pan.instance.position = position
		const [l, r] = renderBlock(pan, [[1]], 2)
		near(l[0] + r[0], Math.SQRT2 + (1 - Math.SQRT2) * position ** 2)
		near(r[0] - l[0], position)
	}
})

test('prewarped filters work without external math functions', () => {
	const g = Math.tan(Math.PI * fc / sampleRate)
	for (const [entry, parameters, channels] of [['lp1', { g }, 1], ['svf', { g, k: 1 / q }, 3]]) {
		const [, code] = compile({ file: 'lib/filters.crm', entry: entry + '_g', controls: Object.keys(parameters) }, 'C')
		assert.doesNotMatch(code.str, /<math\.h>|tanf\(/)
		const direct = block('filters', entry + '_g', parameters)
		const tuned = block('filters', entry, entry === 'lp1' ? { fc } : { fc, q })
		assert.deepEqual(renderBlock(direct, [impulse], channels), renderBlock(tuned, [impulse], channels))
	}
})

test('IIR feedback uses normalized denominator coefficients', () => {
	const first = block('iir', 'iir1', { b0: 1, b1: 0.5, a1: -0.25 })
	const second = block('iir', 'iir2', { b0: 1, b1: 0.5, b2: -0.5, a1: -0.25, a2: 0.25 })
	const x = [[1, 0, 0, 0]]
	assert.deepEqual(renderBlock(first, x)[0], Float32Array.of(1, 0.75, 0.1875, 0.046875))
	assert.deepEqual(renderBlock(second, x)[0], Float32Array.of(1, 0.75, -0.5625, -0.328125))
})

test('WDF adaptors conserve power across unequal port resistances', () => {
	for (const [entry, params, a] of [
		['wdf_3port', { Rl: 2, Rr: 3 }, [1, 0.5, -1]],
		['wdf_4port', { R1: 2, R2: 3, R3: 5 }, [1, 0.5, -1, 0.25]]
	]) {
		for (const kind of ['series', 'parallel']) {
			const adaptor = block('wdf', entry + '_' + kind, params)
			const b = renderBlock(adaptor, a.map(x => [x]), a.length + 1).map(ch => ch[0])
			const resistance = [b.pop(), ...Object.values(params)]
			const power = waves => waves.reduce((sum, v, i) => sum + v * v / resistance[i], 0)
			near(power(a), power(b))
		}
	}
})

test('first-order filters are complementary at the prewarped cutoff', () => {
	const run = (entry, params = {}) => renderBlock(block('filters', entry, { fc, ...params }), [impulse])[0]
	const lp = run('lp1')
	const hp = run('hp1')
	const ap = run('ap1')
	near(magnitude(lp, fc), Math.SQRT1_2)
	near(magnitude(hp, fc), Math.SQRT1_2)
	for (let i = 0; i < lp.length; i++)
		near(lp[i] + hp[i], impulse[i])
	assert.deepEqual(run('mm1', { cx: -1, clp: 2 }), ap)
	for (const f of [0, fc, 10000, sampleRate / 2])
		near(magnitude(ap, f), 1)
})

test('SVF modes reconstruct the input and retain their tuning after reset', () => {
	const svf = block('filters', 'svf', { fc, q })
	const modes = renderBlock(svf, [impulse], 3)
	const [lp, bp, hp] = modes
	for (let i = 0; i < lp.length; i++)
		near(lp[i] + bp[i] / q + hp[i], impulse[i])
	for (const [i, name] of ['lp2', 'bp2', 'hp2'].entries()) {
		assert.deepEqual(renderBlock(block('filters', name, { fc, q }), [impulse])[0], modes[i])
		near(magnitude(modes[i], fc), q)
	}
	svf.instance.setSampleRate(96000)
	svf.instance.reset()
	const next = renderBlock(svf, [impulse], 3)
	near(magnitude(next[1], fc, 96000), q)
})

test('the notch cancels at cutoff and the allpass preserves magnitude', () => {
	const notch = renderBlock(block('filters', 'notch', { fc, q }), [impulse])[0]
	const ap = renderBlock(block('filters', 'ap2', { fc, q }), [impulse])[0]
	const mm = block('filters', 'mm2', { fc, q, cx: 0, clp: 1, cbp: 0, chp: 1 })
	const sum = renderBlock(mm, [impulse])[0]
	for (let i = 0; i < sum.length; i++)
		near(sum[i], notch[i])
	near(magnitude(notch, fc), 0)
	for (const f of [0, fc, 12000, sampleRate / 2])
		near(magnitude(ap, f), 1)
})

test('EQ gains at DC, cutoff and Nyquist match boost and cut in dB', () => {
	for (const db of [-12, 0, 9]) {
		const level = 10 ** (db / 20)
		const half = Math.sqrt(level)
		for (const [name, low, center, high] of [
			['peak', 1, level, 1],
			['ls1', level, half, 1], ['ls2', level, half, 1],
			['hs1', 1, half, level], ['hs2', 1, half, level]
		]) {
			const params = name.endsWith('1') ? { fc, db } : { fc, q, db }
			const [h] = renderBlock(block('eq', name, params), [impulse])
			near(magnitude(h, 0), low)
			near(magnitude(h, fc), center)
			near(magnitude(h, sampleRate / 2), high)
			if (db === 0)
				assert.deepEqual(h, impulse)
		}
	}
})
