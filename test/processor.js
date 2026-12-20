const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const zampogna = require('../src/zampogna')

function compile(example, target) {
	const { entry, controls, initial, optimizations } = example
	const filename = example.file && path.join(__dirname, '..', example.file)
	const source = example.source ?? fs.readFileSync(filename, 'utf8')
	const warn = console.warn
	console.warn = () => {}
	try {
		return zampogna.compile(source, entry, target, { filename, controls, initial, optimizations })
	}
	finally {
		console.warn = warn
	}
}

function loadProcessor(files, sampleRate = 48000, externals = {}) {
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
	Object.assign(processor.instance, example.parameters)
	return processor
}

function renderBlock(processor, inputs, channels = 1) {
	const outputs = Array.from({ length: channels }, () => new Float32Array(inputs[0].length))
	processor.process([inputs], [outputs], {})
	return outputs
}

function near(actual, expected) {
	assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' != ' + expected)
}

function magnitude(h, frequency, rate = 48000) {
	const w = 2 * Math.PI * frequency / rate
	let re = 0, im = 0
	for (let i = 0; i < h.length; i++) {
		re += h[i] * Math.cos(w * i)
		im -= h[i] * Math.sin(w * i)
	}
	return Math.hypot(re, im)
}

module.exports = { compile, loadProcessor, createProcessor, renderBlock, near, magnitude }
