const fs = require('node:fs')

const rate = 48000
const notes = [110, 164.81, 220, 277.18, 146.83, 220, 329.63, 440]
const noteDuration = 0.5
const seconds = notes.length * noteDuration
const length = seconds * rate
const pi = Math.PI

function signals() {
	const impulse = new Float32Array(length)
	const sweep = new Float32Array(length)
	const bursts = new Float32Array(length)
	const pluck = new Float32Array(length)
	const k = Math.log(18000 / 30) / seconds
	let seed = 42
	impulse[0] = 1
	for (let i = 0; i < length; i++) {
		const t = i / rate
		const fade = Math.min(1, t * 100, (seconds - t) * 100)
		sweep[i] = 0.35 * fade * Math.sin(2 * pi * 30 * Math.expm1(k * t) / k)
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
		const u = t % noteDuration
		if (u < 0.3)
			bursts[i] = 0.4 * (seed / 2 ** 31 - 1)

		const phase = 2 * pi * notes[Math.floor(t / noteDuration)] * u
		let sample = 0
		for (let h = 1; h <= 24; h++)
			sample += Math.sin(h * phase) * Math.exp(-(4 + h) * u) / h
		pluck[i] = 0.16 * sample * Math.min(1, u * 500, (noteDuration - u) * 100)
	}
	return { impulse, sweep, bursts, pluck }
}

// Mono IEEE float preserves the level of both outputs and the residual.
function wav(path, samples) {
	const header = Buffer.alloc(44)
	header.write('RIFF')
	header.writeUInt32LE(36 + samples.byteLength, 4)
	header.write('WAVEfmt ', 8)
	header.writeUInt32LE(16, 16)
	header.writeUInt16LE(3, 20)
	header.writeUInt16LE(1, 22)
	header.writeUInt32LE(rate, 24)
	header.writeUInt32LE(rate * 4, 28)
	header.writeUInt16LE(4, 32)
	header.writeUInt16LE(32, 34)
	header.write('data', 36)
	header.writeUInt32LE(samples.byteLength, 40)
	fs.writeFileSync(path, Buffer.concat([header, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)]))
}

module.exports = { signals, rate, length, wav }
