const test = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const parser = require('../src/parser')
const zampogna = require('../src/zampogna')
const bundle = require('../scripts/gen-web')

const browser = {}
test.before(async () => {
	vm.runInNewContext(await bundle(), browser)
})

function compile(code, options, compiler = zampogna) {
	return compiler.compile(code, 'main', 'C', options)
}

function tempDir(t) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zampogna-'))
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
	return dir
}

function sources(files) {
	return {
		filename: '/main.crm',
		resolve: (from, name) => path.posix.resolve(path.posix.dirname(from), name),
		readFile: name => files[name]
	}
}

test('the parser keeps includes in source order without loading files', () => {
	const source = [
		'# include "ignored.crm"',
		'  include "my lib/a.crm"; # local',
		'k = 2.0',
		'\tinclude <mix.crm>'
	].join('\r\n')
	const { stmts } = parser.parse(source)
	assert.deepEqual(stmts[0], { name: 'INCLUDE', path: 'my lib/a.crm', local: true, line: 2 })
	assert.equal(stmts[1].name, 'ASSIGNMENT')
	assert.deepEqual(stmts[2], { name: 'INCLUDE', path: 'mix.crm', local: false, line: 4 })
})

test('include paths must be complete and on their own line', () => {
	for (const line of ['include', 'include\n<a.crm>', 'include ""', 'include <>', 'include "a.crm', 'include <a.crm> k = 1',
		'include "a.crm"; include "b.crm"', 'include <a.crm\nb.crm>'])
		assert.throws(() => compile('k = 2.0\n' + line), /<input>:2: error: expected include/)
	assert.throws(() => compile('k = 2.0; include <mix.crm>'), /<input>:1: error: include .*on its own line/)
	assert.throws(() => compile('k = 2.0 ...\ninclude <mix.crm>'), /<input>:2: error: include .*on its own line/)
})

test('CLI resolves nested includes from each file and shares dependencies', t => {
	const dir = tempDir(t)
	const src = path.join(dir, 'src')
	const lib = path.join(src, 'my lib')
	fs.mkdirSync(lib, { recursive: true })

	const common = 'gain = 2.0'
	const a = 'y = a(x) { y = gain * x; }'
	const b = 'y = b(x) { y = gain * x + 1.0; }'
	const main = 'y = main(x) { y = a(x) + b(x); }'
	fs.writeFileSync(path.join(lib, 'common.crm'), common)
	fs.writeFileSync(path.join(lib, 'a.crm'), 'include "common.crm"\n' + a)
	fs.writeFileSync(path.join(src, 'b.crm'), 'include "./my lib/common.crm"\n' + b)
	fs.writeFileSync(path.join(src, 'main.crm'), [
		'include "my lib/a.crm"; # shared gain',
		main,
		'include "b.crm"'
	].join('\r\n'))

	const cli = require.resolve('../src/zampogna-cli')
	execFileSync(process.execPath, [cli, '-i', 'main', '-t', 'C', 'src/main.crm'], { cwd: dir })
	for (const file of compile([common, a, main, b].join('\n')))
		assert.equal(fs.readFileSync(path.join(dir, 'build', 'C', file.name), 'utf8'), file.str)
})

test('Node recognizes an include of the entry file through a symlink', t => {
	const dir = tempDir(t)
	const src = path.join(dir, 'src')
	const link = path.join(dir, 'alias')
	fs.mkdirSync(src)
	fs.writeFileSync(path.join(src, 'main.crm'), 'y = main(x) { y = x; }')
	fs.symlinkSync(src, link, 'junction')
	const filename = path.join(link, 'main.crm')
	assert.throws(() => compile('include "main.crm"', { filename }), /circular include/)
})

test('CLI searches -I directories in order, then the standard library', t => {
	const dir = tempDir(t)
	for (const name of ['src', 'first dir', 'second'])
		fs.mkdirSync(path.join(dir, name))
	const main = 'y = main(x) { y = gain(x, factor); }'
	const wrong = 'factor = 0.0'
	fs.writeFileSync(path.join(dir, 'src/main.crm'), 'include <mix.crm>\n' + main)
	fs.writeFileSync(path.join(dir, 'src/mix.crm'), wrong)
	fs.writeFileSync(path.join(dir, 'first dir/mix.crm'), 'include "level.crm"\ninclude <gain.crm>')
	fs.writeFileSync(path.join(dir, 'first dir/level.crm'), 'factor = 3.0')
	fs.writeFileSync(path.join(dir, 'second/mix.crm'), wrong)
	fs.writeFileSync(path.join(dir, 'second/gain.crm'), 'include <control.crm>\ny = gain(x, g) { y = x * g; }')

	const cli = require.resolve('../src/zampogna-cli')
	execFileSync(process.execPath, [cli, '-i', 'main', '-t', 'C', '-I', 'first dir', '-Isecond', 'src/main.crm'], { cwd: dir })
	const expected = compile('factor = 3.0\ny = gain(x, g) { y = x * g; }\n' + main)
	for (const file of expected)
		assert.equal(fs.readFileSync(path.join(dir, 'build/C', file.name), 'utf8'), file.str)
})

test('CLI rejects a missing directory before -Idir', () => {
	const cli = require.resolve('../src/zampogna-cli')
	assert.throws(() => execFileSync(process.execPath, [cli, '-I', '-Isecond'], { stdio: 'pipe' }), /zampogna: error: .*?-I/)
})

test('CLI reports errors in the included file without a JavaScript stack trace', t => {
	const cwd = tempDir(t)
	fs.writeFileSync(path.join(cwd, 'main.crm'), 'include "divide.crm"\nint y = main(int n) { y = divide(n); }')
	fs.writeFileSync(path.join(cwd, 'divide.crm'), 'int y = divide(int n) {\n y = n / 0\n}')
	const cli = require.resolve('../src/zampogna-cli')
	const run = (...args) => execFileSync(process.execPath, [cli, '--initial-block', 'main', ...args],
		{ cwd, stdio: 'pipe' })
	assert.throws(() => run('main.crm', 'divide.crm'), /zampogna: error: expected one input file/)
	assert.throws(() => run('main.crm'), error => {
		assert.equal(error.stderr.toString().trim(), fs.realpathSync(path.join(cwd, 'divide.crm')) +
			':2: error: integer division by zero')
		return true
	})
})

test('CLI warnings name unused declarations and external calls at their source', t => {
	const cwd = tempDir(t)
	fs.writeFileSync(path.join(cwd, 'main.crm'), `factor = 0.1
y = main(x, k) {
	y = MyFunction(x)
	t = 0.0
	z = f(v) { z = v; }
}`)
	const cli = require.resolve('../src/zampogna-cli')
	const run = spawnSync(process.execPath, [cli, '-i', 'main', 'main.crm'], { cwd, encoding: 'utf8' })
	assert.equal(run.status, 0)
	assert.equal(run.stdout, '')
	assert.deepEqual(run.stderr.trim().split('\n').sort(), [
		'main.crm:1: warning: unused constant factor',
		'main.crm:2: warning: unused input k',
		'main.crm:3: warning: unknown external function MyFunction',
		'main.crm:4: warning: unused variable t',
		'main.crm:5: warning: unused block f'
	])
})

test('parser diagnostics preserve Jison details and report the same line in Node and the browser', () => {
	for (const compiler of [zampogna, browser.zampogna]) {
		for (const sourceMap of [false, true]) {
			const options = { filename: 'main.crm', sourceMap }
			assert.throws(() => compiler.buildGraph('y = main(x) {\r\n y = x +\r\n\r\n}', options), error => {
				assert.equal(error.message, 'main.crm:2: error: unexpected end of line')
				assert.equal(error.loc.file, 'main.crm')
				assert.equal(error.loc.line, 2)
				assert.equal(error.hash.token, 'NEWLINE')
				return true
			})
			assert.throws(() => compiler.buildGraph('y = main(x) {\n y = $\n}', options),
				/main\.crm:2: error: unrecognized input\n.*\$.*\n-*\^/)
		}
	}
})

test('quoted includes stay local and share file identity with angle includes', t => {
	const dir = tempDir(t)
	const filename = path.join(dir, 'main.crm')
	const main = 'y = main(x) { y = x * k; }'
	fs.writeFileSync(path.join(dir, 'mix.crm'), 'k = 2.0')
	const both = 'include <mix.crm>\ninclude "./mix.crm"\n' + main
	assert.deepEqual(compile(both, { filename, includePaths: [dir] }), compile('k = 2.0\n' + main))
	assert.throws(() => compile('include "filters.crm"', { filename }), /include "filters.crm"/)
	assert.throws(() => compile('include <mix.crm>\n' + main, { filename }), /undefined identifier: k/)
	fs.writeFileSync(filename, 'include <main.crm>')
	assert.throws(() => compile('include <main.crm>', { filename, includePaths: [dir] }), /circular include/)
})

test('standard includes work without a filename in Node and the browser', () => {
	const code = [
		'include <eq.crm>; # also includes filters',
		'include <filters.crm>',
		'y = main(x) { y = peak(x, 1000.0, 1.0, 3.0); }'
	].join('\n')
	const run = options => compile(code, options, browser.zampogna)
	const expected = compile(code)
	assert.match(expected[1].str, /tanf\(/)
	assert.equal(run()[1].str, expected[1].str)

	const filters = fs.readFileSync(path.join(__dirname, '../lib/filters.crm'), 'utf8')
	const options = sources({
		'/custom/filters.crm': 'include "custom.crm"',
		'/custom/custom.crm': filters.replace('tan(', 'sin(')
	})
	options.includePaths = ['/absent', '/custom']
	const custom = compile(code, options)
	assert.match(custom[1].str, /sinf\(/)
	assert.equal(run(options)[1].str, custom[1].str)
})

test('an async reader cannot silently fall back to the standard library', () => {
	const options = sources({})
	options.includePaths = ['/custom']
	options.readFile = async () => ''
	assert.throws(() => compile('include <mix.crm>\ny = main(x) { y = gain(x, 2.0); }', options),
		/readFile.*synchronously/)
})

test('invalid include paths and library errors are reported at the source', t => {
	for (const includePaths of ['dir', [1], ['']])
		assert.throws(() => compile('y = main(x) { y = x; }', { includePaths }), /includePaths/)
	assert.throws(() => compile('# test\ninclude <missing.crm>'), /<input>:2: error: include <missing.crm>/)
	assert.throws(() => compile('include <>'), /expected include/)
	const dir = tempDir(t)
	fs.writeFileSync(path.join(dir, 'mix.crm'), 'y = ;')
	assert.throws(() => compile('include <mix.crm>', { includePaths: [dir] }), /mix\.crm:1: error: unexpected ";"/)
})

test('browser loads each source once per compilation', () => {
	const code = 'include "lib.crm"\ninclude "./lib.crm"\ninclude <lib.crm>\ny = main(x) { y = twice(x); }'
	const run = (source, options) => compile(source, options, browser.zampogna)
	const filename = '/main.crm'
	assert.throws(() => run(code, { filename }), /provide resolve and readFile/)

	const options = sources({})
	options.includePaths = ['/']
	let reads = 0
	options.readFile = name => {
		assert.equal(name, '/lib.crm')
		reads++
		return 'y = twice(x) { y = x + x; }'
	}
	run(code, options)
	run(code, options)
	assert.equal(reads, 2)
})

test('include cycles report the chain before reading a file again', () => {
	const options = sources({ '/a.crm': 'include "main.crm"' })
	assert.throws(() => compile('include "a.crm"', options),
		/circular include: \/main\.crm -> \/a\.crm -> \/main\.crm/)
	assert.throws(() => compile('include "./main.crm"', options), /circular include/)
})

test('include and syntax errors identify the source file and line', () => {
	const code = 'include "lib/a.crm"'
	assert.throws(() => compile(code), /include requires a source filename/)
	assert.throws(() => compile(code, sources({ '/lib/a.crm': '# comment\ninclude "b.crm"' })),
		/\/lib\/a\.crm:2: error: include "b\.crm"/)
	assert.throws(() => compile(code, sources({ '/lib/a.crm': 'include ""' })),
		/\/lib\/a\.crm:1: error: expected include/)
	assert.throws(() => compile(code, sources({ '/lib/a.crm': 'x = 1.0\ny = ;' })),
		/\/lib\/a\.crm:2: error: unexpected ";"/)
	assert.throws(() => compile(code + '\ny = ;', sources({ '/lib/a.crm': 'x = 1.0\n\n' })),
		/\/main\.crm:2: error: unexpected ";"/)
	assert.throws(() => compile(code, sources({ '/lib/a.crm': 'x = 1.0\ny = \n' })),
		/\/lib\/a\.crm:2: error: unexpected end of line/)
})

test('each file must parse on its own before any of its dependencies are read', () => {
	const options = sources({})
	let reads = 0
	options.readFile = () => {
		reads++
		return 'y = main(x) {\n    y = x;'
	}
	assert.throws(() => compile('include "lib.crm"\n}', options), /\/main\.crm:2: error: unexpected "}"/)
	assert.equal(reads, 0)
	assert.throws(() => compile('include "lib.crm"', options), /\/lib\.crm:2: error: unexpected end of input/)
	assert.equal(reads, 1)
})

test('includes share file scope and reject duplicate definitions', () => {
	const options = sources({ '/a.crm': 'gain = 2.0', '/b.crm': 'gain = 3.0' })
	assert.throws(() => compile('include "a.crm"\ninclude "b.crm"', options), /identifier assigned twice: gain/)
	assert.throws(() => compile('y = main(x) { # }\ninclude "a.crm"\ny = x;\n}', options),
		/\/main\.crm:2: error: include is only allowed at file scope/)
})

test('include is a reserved keyword', () => {
	for (const source of [
		'include = 2',
		'y = include(x) { y = x; }',
		'y = main(include) { y = include; }',
		'y = main(x) { y = ...\n include < x; }'
	])
		assert.throws(() => parser.parse(source), /include/i)
})

test('identifiers starting with include still work in comparisons', () => {
	const code = 'include_gain = 2.0\ny = main(x) { y = float(include_gain < x); }'
	assert.deepEqual(compile('# include "missing.crm"\n' + code), compile(code))
	assert.deepEqual(compile(code.replace('= include_gain', '= ...\n include_gain')), compile(code))
})

test('dots in a library filename do not continue the next line', () => {
	const options = sources({ '/lib/a...crm': 'a = 1.0', '/lib/b.crm': 'b = 2.0' })
	options.includePaths = ['/lib']
	const main = 'y = main(x) { y = a + b + x; }'
	assert.deepEqual(compile('include <a...crm>\ninclude <b.crm>\n' + main, options),
		compile('a = 1.0\nb = 2.0\n' + main))
})
