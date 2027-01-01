const test = require('node:test')
const assert = require('node:assert/strict')
const { buildGraph, flatten, inspect, compileGraph } = require('../src/zampogna')

test('a range indexes the original file, including comments, CRLF and continuations', () => {
	const main = 'include "gain.crm"\r\ny = main(x) { y = gain(x); }'
	const gain = '# 🎧\r\ny = gain(x) { y = x * ...\r\n  delay1(y); @y = 0.0; }'
	const options = {
		filename: 'input.crm', resolve: (_, path) => path,
		readFile: path => path === 'gain.crm' ? gain : undefined
	}
	const mapped = buildGraph(main, { ...options, sourceMap: true })
	const { sourceMap, ...program } = JSON.parse(JSON.stringify(mapped))
	assert.deepEqual(program, buildGraph(main, options))
	assert.deepEqual(sourceMap.files, { 'input.crm': main, 'gain.crm': gain })
	const text = ({ file, start, end }) => sourceMap.files[file].slice(start, end)
	const [, helper, entry] = program.definitions
	assert.equal(text(sourceMap.definitions[helper.id]), 'gain')
	const ranges = node => sourceMap.nodes[node.id].map(text)
	assert.deepEqual(ranges(entry.nodes.find(n => n.op === 'BLOCK_CALL')), ['gain(x)'])
	assert.deepEqual(ranges(helper.nodes.find(n => n.op === 'TIMES_EXPR')), ['x * ...\r\n  delay1(y)'])
	assert.deepEqual(ranges(helper.nodes.find(n => n.name === 'y')), ['y', 'y', 'y', '@y'])
	for (const def of [entry, helper])
		assert.deepEqual(ranges(def.nodes.find(n => n.name === 'x')), ['x', 'x'])
})

test('multiple calls share computations but keep separate state and source identities', () => {
	const code = `y = main(x, a) { y = lp(lp(x, a), a); }
		y = lp(x, a) { y = delay1(x) * sin(a); }`
	const flat = flatten(buildGraph(code, { sourceMap: true }), 'main')
	const options = { controls: ['a'] }
	const { sourceMap, prepared, optimized } = inspect(flat, { ...options, sourceMap: true })
	assert.deepEqual({ prepared, optimized }, inspect(flat, options))
	const calls = prepared.process.nodes.filter(n => n.name === 'sin')
	assert.equal(calls.length, 2)
	assert.equal(calls[0].origin, calls[1].origin)
	assert.notEqual(calls[0].instance, calls[1].instance)
	const shared = optimized.process.nodes.find(n => n.name === 'sin')
	assert.deepEqual(sourceMap.process[shared.id], calls.map(n => n.id))
	const delays = optimized.process.nodes.filter(n => n.op === 'DELAY1_EXPR')
	assert.equal(delays.length, 2)
	assert.ok(delays.every(n => !sourceMap.process[n.id]))
	const unmerged = inspect(flat, { ...options, sourceMap: true, optimizations: { cse: false } })
	assert.deepEqual(unmerged.sourceMap, { process: {}, init: {} })
	assert.deepEqual(compileGraph(flat, 'C', { ...options, sourceMap: true }), compileGraph(flat, 'C', options))
})

test('init and process have separate sets of common expressions', () => {
	const code = 'y = main(x) { y = delay1(a) + delay1(b); a = x * 2.0; b = x * 3.0; @a = 1.0; @b = 1.0; }'
	const flat = flatten(buildGraph(code), 'main')
	const { sourceMap, prepared, optimized } = inspect(flat, { sourceMap: true })
	const constants = prepared.init.nodes.filter(n => n.value === 1)
	assert.equal(constants.length, 2)
	const shared = optimized.init.nodes.find(n => n.value === 1)
	assert.deepEqual(sourceMap.init[shared.id], constants.map(n => n.id))
	assert.deepEqual(sourceMap.process, {})
})

test('references bind to their own scope even when names repeat', () => {
	const code = `y = main(x) {
		y = inner(x) { y = x + a; }
		y = if (bool(x)) { y = inner(x); } else { y = a; }
		a = 1.0
	}`
	const { definitions, sourceMap } = buildGraph(code, { sourceMap: true })
	const [, main, inner] = definitions
	const offsets = (def, name) => sourceMap.nodes[def.nodes.find(n => n.name === name).id]
		.map(loc => loc.start).sort((a, b) => a - b)
	const occurrences = name => [...code.matchAll(new RegExp(name, 'g'))].map(m => m.index)
	const x = occurrences('x')
	assert.deepEqual(offsets(main, 'x'), [x[0], x[3], x[4]])
	assert.deepEqual(offsets(inner, 'x'), [x[1], x[2]])
	assert.deepEqual(offsets(main, 'a'), occurrences('\\ba\\b'))
	const branch = main.nodes.find(n => n.op === 'IF_THEN_ELSE')
	const [loc] = sourceMap.nodes[branch.id]
	assert.equal(code.slice(loc.start, loc.end), 'if')
})
