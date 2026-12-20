const test = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const examples = require('../examples')

const script = path.join(__dirname, '../examples/build.js')

function workspace(t) {
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'zampogna-'))
	t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
	const run = (...args) => execFileSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8', stdio: 'pipe' })
	return { run, out: path.join(cwd, 'build/examples') }
}

test('the default build writes C++ for every entry, including variants', t => {
	const { run, out } = workspace(t)
	run()
	assert.deepEqual(fs.readdirSync(out).sort(), Object.keys(examples).sort())
	for (const entry of Object.keys(examples))
		assert.ok(fs.existsSync(path.join(out, entry, 'cpp', entry + '.cpp')), entry)
})

test('printed commands identify the source and entry without building', t => {
	const { run, out } = workspace(t)
	const commands = run('--print', '-t', 'C', 'rc_lowpass3', 'diode_clipper')
	assert.deepEqual(commands.trim().split('\n'), [
		'node src/zampogna-cli.js -t C -i rc_lowpass3 -c cutoff -V cutoff=0.5 -o build/examples/rc_lowpass3 examples/wdf/rc_lowpass.crm',
		'node src/zampogna-cli.js -t C -i diode_clipper -o build/examples/diode_clipper examples/analog/diode_clipper.crm'
	])
	assert.ok(!fs.existsSync(out))
})

test('the example builder validates names before writing and combines selections once', t => {
	const { run, out } = workspace(t)
	assert.throws(() => run('amp', 'missing'), /Unknown example/)
	assert.throws(() => run('-t', 'missing'), /Unknown target/)
	assert.match(run('--list', 'basic'), /tremolo/)
	assert.ok(!fs.existsSync(out))

	const log = run('-t', 'js', 'basic', 'amp', 'mono_bass')
	const entries = Object.values(examples).filter(e => e.group === 'basic').map(e => e.entry)
	entries.push('mono_bass')
	assert.equal(log.trim().split('\n').length, entries.length)
	assert.deepEqual(fs.readdirSync(out).sort(), entries.sort())
	for (const entry of entries)
		assert.ok(fs.existsSync(path.join(out, entry, 'js', 'processor.js')), entry)
})
