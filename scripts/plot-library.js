const fs = require('node:fs')
const path = require('node:path')
const { createProcessor, renderBlock, magnitude } = require('../test/processor')

const sampleRate = 48000
const dir = path.join(__dirname, '../lib/plots')
fs.mkdirSync(dir, { recursive: true })

function run(file, entry, input, initial, channels = 1) {
	const processor = createProcessor({
		file: 'lib/' + file + '.crm', entry, sampleRate, initial, controls: Object.keys(initial)
	})
	return renderBlock(processor, [input], channels)
}

const blue = '#1559ba', orange = '#c44714', green = '#007a61', gray = '#67748a'

function points(data, x, y, rectangular) {
	const last = data.length - 1
	const stride = Math.ceil(data.length / 400)
	const result = []
	for (let i = 0; i <= last; i++) {
		if (rectangular) {
			if (data[i] === data[i - 1] && data[i] === data[i + 1])
				continue
		} else if (i % stride && i !== last)
			continue
		result.push(x(i / last).toFixed(1) + ',' + y(data[i]).toFixed(1))
	}
	return result.join(' ')
}

function plot(name, unit, xticks, yticks, traces) {
	const frequencyAxis = unit === 'Hz'
	const left = 64, right = 756, top = 48, bottom = 194
	const scale = frequencyAxis ? Math.log : x => x
	const start = scale(xticks[0]), span = scale(xticks.at(-1)) - start
	const x = t => left + (right - left) * t
	const y = v => bottom - (bottom - top) * (v - yticks[0]) / (yticks.at(-1) - yticks[0])
	const svg = [
		'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="232" viewBox="0 0 800 232" font-family="sans-serif" font-size="14" fill="#34445a">',
		'<title>' + traces.map(([label]) => label).join(' · ') + '</title>',
		'<rect width="800" height="232" fill="white"/>'
	]
	for (const tick of xticks) {
		const pos = x((scale(tick) - start) / span).toFixed(1)
		let label = tick >= 1000 ? tick / 1000 + 'k' : tick
		if (tick === xticks.at(-1))
			label = frequencyAxis ? tick / 1000 + ' kHz' : tick + ' ms'
		svg.push(`<path d="M${pos} ${top}V${bottom}" stroke="#e1e6ed"/>`,
			`<text x="${pos}" y="218" text-anchor="middle">${label}</text>`)
	}
	for (const tick of yticks) {
		const pos = y(tick)
		const label = tick + (frequencyAxis && tick === yticks.at(-1) ? ' dB' : '')
		svg.push(`<path d="M${left} ${pos}H${right}" stroke="${tick === 0 ? '#aab6c6' : '#e1e6ed'}"/>`,
			`<text x="54" y="${pos + 5}" text-anchor="end">${label}</text>`)
	}
	for (const [i, [label, color, data, rectangular]] of traces.entries()) {
		if (!data.every(Number.isFinite))
			throw new Error(name + ': non-finite value in ' + label)
		const pos = left + i * 235
		const dash = rectangular ? ' stroke-dasharray="6 4"' : ''
		svg.push(`<path d="M${pos} 23h26" stroke="${color}" stroke-width="3"${dash}/>`,
			`<text x="${pos + 34}" y="28" font-weight="600">${label}</text>`,
			`<polyline points="${points(data, x, y, rectangular)}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round"${dash}/>`)
	}
	fs.writeFileSync(path.join(dir, name + '.svg'), svg.join('\n') + '\n</svg>\n')
}

const impulse = new Float32Array(2048)
impulse[0] = 1
const hz = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]

const frequencies = Array.from({ length: 301 }, (_, i) => hz[0] * (hz.at(-1) / hz[0]) ** (i / 300))
function response(samples) {
	return frequencies.map(f => 20 * Math.log10(magnitude(samples, f, sampleRate)))
}

const [lp, bp, hp] = run('filters', 'svf', impulse, { fc: 1000, q: 0.707 }, 3)
plot('svf', 'Hz', hz, [-80, -60, -40, -20, 0], [
	['Lowpass', blue, response(lp)],
	['Bandpass', orange, response(bp)],
	['Highpass', green, response(hp)]
])

function eq(entry, fc, q, db) {
	return response(run('eq', entry, impulse, { fc, q, db })[0])
}

plot('eq', 'Hz', hz, [-12, -6, 0, 6, 12], [
	['Low shelf +9 dB', blue, eq('ls2', 150, 0.707, 9)],
	['Peak −9 dB', orange, eq('peak', 1000, 1, -9)],
	['High shelf +6 dB', green, eq('hs2', 6000, 0.707, 6)]
])

function signal(ms, value) {
	const samplesPerMs = sampleRate / 1000
	return Float32Array.from({ length: ms * samplesPerMs + 1 }, (_, i) => value(i / samplesPerMs))
}

const frequency = 500
const step = frequency / sampleRate
const phase = signal(4, t => (t * frequency / 1000) % 1)
plot('osc', 'ms', [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], [-1, -0.5, 0, 0.5, 1], [
	['Saw', blue, run('osc', 'osc_saw', phase, { step })[0]],
	['Pulse · 25%', orange, run('osc', 'osc_pulse', phase, { step, width: 0.25 })[0]],
	['Triangle', green, run('osc', 'osc_tri', phase, { step, slope: 0.5 })[0]]
])

const levels = [0, 0.25, 0.5, 0.75, 1]
const gate = signal(160, t => (t >= 10 && t < 50) || (t >= 70 && t < 110))
plot('adsr', 'ms', [0, 20, 40, 60, 80, 100, 120, 140, 160], levels, [
	['Gate', gray, gate, true],
	['ADSR', blue, run('env', 'adsr', gate, { attack: 0.01, decay: 0.02, sustain: 0.5, release: 0.04 })[0]]
])

const pulse = signal(90, t => t >= 5 && t < 45)
plot('control', 'ms', [0, 15, 30, 45, 60, 75, 90], levels, [
	['Input', gray, pulse, true],
	['One pole · 10 ms', blue, run('control', 'one_pole', pulse, { tau: 0.01 })[0]],
	['Slew limit · 50/s', orange, run('control', 'slew_lim', pulse, { up: 50, down: 50 })[0]]
])
