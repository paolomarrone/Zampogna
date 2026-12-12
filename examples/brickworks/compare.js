const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const zampogna = require('../../src/zampogna')
const { signals, rate, length, wav } = require('./signals')

process.chdir(__dirname)
const revision = 'f412e503a08c3ee2656561890eef64365b5a76b7'
const bw = 'build/brickworks'
const blockSize = 128
const stepFrame = Math.round(2.04 * rate / blockSize) * blockSize
const filename = 'compare.crm'
const source = fs.readFileSync(filename, 'utf8')
const cutoff = { fc: 1200 }
const resonant = { ...cutoff, q: 1.25 }
const cases = {
	lp1: cutoff, hp1: cutoff, ap1: cutoff,
	mm1: { ...cutoff, cx: -0.25, clp: 0.6 },
	svf: resonant, notch: resonant, ap2: resonant,
	mm2: { ...resonant, cx: 0.5, clp: -0.5, cbp: 0.25, chp: -0.1 },
	ls1: { ...cutoff, db: 9 }, hs1: { ...cutoff, db: -9 },
	ls2: { ...resonant, db: 9 }, hs2: { ...resonant, db: -9 },
	peak: { ...resonant, db: 9 },
	one_pole: { tau: 0.001 },
	one_pole_asym: { up: 0.001, down: 0.003 },
	env_follow: { attack: 0.001, release: 0.003 },
	slew_lim: { up: 7000, down: 9000 },
	iir1: { b0: 0.3, b1: 0.2, a1: -0.5 },
	iir2: { b0: 0.5, b1: 0.3, b2: 0.2, a1: -0.4, a2: 0.1 },
	balance: { position: -0.35 }, pan: { position: 0.35 },
	dry_wet: { mix: 0.45 }, gain: { level: 0.75 }
}

function checkout() {
	if (!fs.existsSync(bw + '/.git'))
		execFileSync('git', ['init', '-q', bw])
	const git = (...args) => execFileSync('git', ['-C', bw, ...args], { encoding: 'utf8' }).trim()
	if (!fs.existsSync(bw + '/include') || git('rev-parse', 'HEAD') !== revision) {
		git('fetch', '-q', '--depth=1', 'https://github.com/Orastron/brickworks.git', revision)
		git('checkout', '-q', '--detach', revision)
	}
	git('diff', '--exit-code', revision, '--', 'include')
}

function setters(name) {
	return {
		fc: 'cutoff', q: 'Q', cx: 'coeff_x', clp: 'coeff_lp', cbp: 'coeff_bp', chp: 'coeff_hp',
		db: name === 'peak' ? 'peak_gain_dB' : name.startsWith('ls') ? 'dc_gain_dB' : 'high_gain_dB',
		attack: 'attack_tau', release: 'release_tau',
		up: name === 'slew_lim' ? 'max_rate_up' : 'tau_up',
		down: name === 'slew_lim' ? 'max_rate_down' : 'tau_down',
		position: name, mix: 'wet', level: 'gain_lin'
	}
}

function generate(name, params, dir) {
	fs.mkdirSync(dir, { recursive: true })
	const warn = console.warn
	console.warn = (...args) => {
		if (!/^Using unknown external function (tanf|powf)$/.test(args.at(-1)))
			warn(...args)
	}
	try {
		const files = zampogna.compile(null, false, source, name, Object.keys(params), params, 'C', { filename })
		for (const f of files)
			fs.writeFileSync(dir + '/' + f.name, f.str)
	} finally {
		console.warn = warn
	}
}

function reference(name, params, inputs, outputs) {
	if (name === 'iir1') {
		const { b0, b1, a1 } = params
		return {
			init: 'float s = 0.f;',
			render: `bw_iir1_process(x, ${outputs}, &s, ${b0}, ${b1}, ${a1}, n);`
		}
	}
	if (name === 'iir2') {
		const { b0, b1, b2, a1, a2 } = params
		return {
			init: 'float s1 = 0.f, s2 = 0.f;',
			render: `bw_iir2_process(x, ${outputs}, &s1, &s2, ${b0}, ${b1}, ${b2}, ${a1}, ${a2}, n);`
		}
	}

	const fn = 'bw_' + name
	const init = [`${fn}_coeffs c;`, `${fn}_init(&c);`, `${fn}_set_sample_rate(&c, ${rate});`]
	if (name === 'peak')
		init.push('bw_peak_set_use_bandwidth(&c, 0);')
	const set = setters(name)
	for (const [k, v] of Object.entries(params))
		init.push(`${fn}_set_${set[k] || k}(&c, ${v});`)
	init.push(`${fn}_reset_coeffs(&c);`)

	let state = ''
	if (!['gain', 'dry_wet', 'balance', 'pan'].includes(name)) {
		state = '&s, '
		const extra = name === 'svf' ? ', b[0], b[1], b[2]' : ''
		init.push(`${fn}_state s;`, `${fn}_reset_state(&c, &s, 0.f${extra});`)
	}
	return {
		init: init.join('\n\t'),
		render: `${fn}_process(&c, ${state}${inputs}, ${outputs}, n);`
	}
}

function build(name, params, dir, { step, bwTan }) {
	const ref = { one_pole_asym: 'one_pole', smooth: 'gain' }[name] || name
	const channels = { svf: ['lp', 'bp', 'hp'], balance: ['l', 'r'], pan: ['l', 'r'] }[ref] || ['y']
	const stereo = ['balance', 'dry_wet'].includes(ref)
	const inputs = stereo ? 'x, other + offset' : 'x'
	const secondInput = stereo ? `static float other[frames];
	for (int i = 173; i < frames; i++)
		other[i] = -0.75f * input[i - 173];` : ''
	const outputs = prefix => channels.map((_, i) => prefix + '[' + i + '] + offset').join(', ')
	const { init, render } = reference(ref, params, inputs, outputs('b'))
	const update = step ? `if (offset == ${stepFrame}) {
			${name}_set_parameter(&p, p_level, 1.f);
			bw_gain_set_gain_lin(&c, 1.f);
		}` : ''
	const runner = `#include <math.h>
#include <stdio.h>
#include <bw_${ref}.h>
${bwTan ? '#include <bw_math.h>\n#define tanf bw_tanf' : ''}
#include "${name}.c"

int main(void) {
	enum { frames = ${length}, channels = ${channels.length}, block = ${blockSize} };
	static float input[frames], a[channels][frames], b[channels][frames];
	if (fread(input, sizeof(input), 1, stdin) != 1)
		return 1;
	${secondInput}
	${name} p;
	${name}_init(&p);
	${name}_set_sample_rate(&p, ${rate});
	${init}
	for (int offset = 0; offset < frames; offset += block) {
		const int n = frames - offset < block ? frames - offset : block;
		const float *x = input + offset;
		${update}
		${name}_process(&p, ${inputs}, ${outputs('a')}, n);
		${render}
	}
	return fwrite(a, sizeof(a), 1, stdout) != 1 || fwrite(b, sizeof(b), 1, stdout) != 1;
}
`
	fs.writeFileSync(dir + '/run.c', runner)
	const exe = dir + '/run'
	execFileSync(process.env.CC || 'cc', ['-std=c99', '-O2', '-I' + bw + '/include', dir + '/run.c', '-lm', '-o', exe])
	return { exe, channels }
}

function measure(a, b, label) {
	let error = 0, power = 0, peak = 0
	for (let i = 0; i < length; i++) {
		const d = a[i] - b[i]
		peak = Math.max(peak, Math.abs(d))
		error += d * d
		power += b[i] * b[i]
	}
	if (!Number.isFinite(error) || !power || !a.some(x => x !== 0))
		throw new Error(label + ': invalid or silent output')
	return { peak, db: 10 * Math.log10(error / power) }
}

function saveAudio(key, a, b) {
	if (a.some(v => Math.abs(v) > 1) || b.some(v => Math.abs(v) > 1))
		throw new Error(key + ': output exceeds full scale')
	const path = 'build/audio/' + key
	wav(path + '-crm.wav', a)
	wav(path + '-bw.wav', b)
	wav(path + '-diff.wav', a.map((v, j) => v - b[j]))
}

function run(name, params, options = {}) {
	const label = name + (options.step ? '_step' : options.bwTan ? '_bw_tan' : '')
	const dir = 'build/' + label
	generate(name, params, dir)
	const { exe, channels } = build(name, params, dir, options)
	for (const [signal, samples] of Object.entries(options.step ? { pluck: inputs.pluck } : inputs)) {
		const size = 2 * channels.length * samples.byteLength
		const data = execFileSync(exe, { input: samples, maxBuffer: size })
		if (data.length !== size)
			throw new Error(label + ': incomplete output')
		const samplesOut = new Float32Array(data.buffer, data.byteOffset, data.length / 4)
		const channel = i => samplesOut.subarray(i * length, (i + 1) * length)
		channels.forEach((out, i) => {
			const a = channel(i)
			const b = channel(i + channels.length)
			const key = channels.length === 1 ? label : label + '_' + out
			const { peak, db } = measure(a, b, key + '/' + signal)
			const value = db === -Infinity ? '−∞' : db.toFixed(1)
			rows.push([key, signal, peak.toExponential(6), db.toFixed(2)].join(','))
			results[key] ??= {}
			results[key][signal] = value
			if (signal === 'pluck') {
				saveAudio(key, a, b)
				console.log(key.padEnd(18), peak.toExponential(3), value.padStart(10))
			}
		})
	}
}

checkout()
const inputs = signals()
const rows = ['output,signal,max_abs_error,relative_rms_db']
const results = {}
fs.mkdirSync('build/audio', { recursive: true })
wav('build/audio/input.wav', inputs.pluck)
console.log('Pluck               max abs    RMS dB rel.')
for (const [name, params] of Object.entries(cases))
	run(name, params)
run('svf', resonant, { bwTan: true })
run('gain', { level: 0.25 }, { step: true })
run('smooth', { level: 0.25 }, { step: true })
fs.writeFileSync('build/results.csv', rows.join('\n') + '\n')
fs.writeFileSync('build/results.js', 'const results = ' + JSON.stringify(results) + '\n')
console.log('Open examples/brickworks/listen.html for playback. Full results in build/results.csv.')
