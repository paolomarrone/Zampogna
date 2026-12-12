const test = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const zampogna = require('../src/zampogna')

function compile(code, options) {
	return zampogna.compile(null, false, code, 'main', [], {}, 'C', options)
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

test('CLI resolves nested includes from each file and shares dependencies', t => {
	const dir = tempDir(t)
	const src = path.join(dir, 'src')
	const lib = path.join(src, 'my lib')
	fs.mkdirSync(lib, { recursive: true })

	const common = 'gain = 2'
	const a = 'y = a(x) { y = gain * x; }'
	const b = 'y = b(x) { y = gain * x + 1; }'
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
	assert.throws(() => compile('include "main.crm"', { filename }), /Circular include/)
})

test('browser loads each source once per compilation', () => {
	const browser = {}
	vm.runInNewContext(fs.readFileSync(require.resolve('../web/zampogna-web'), 'utf8'), browser)
	const code = 'include "lib.crm"\ninclude "./lib.crm"\ny = main(x) { y = twice(x); }'
	const run = (source, options) => browser.zampogna.compile(null, false, source, 'main', [], {}, 'C', options)
	const filename = '/main.crm'
	run('include = 2\ny = main(x) { y = include * x; }', { filename })
	assert.throws(() => run(code, { filename }), /provide resolve and readFile/)

	const options = sources({})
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
		/Circular include: \/main\.crm -> \/a\.crm -> \/main\.crm/)
	assert.throws(() => compile('include "./main.crm"', options), /Circular include/)
})

test('include and syntax errors identify the source file and line', () => {
	const code = 'include "lib/a.crm"'
	assert.throws(() => compile(code), /include requires a source filename/)
	assert.throws(() => compile(code, sources({ '/lib/a.crm': '# comment\ninclude "b.crm"' })),
		/\/lib\/a\.crm:2: include "b\.crm"/)
	assert.throws(() => compile(code, sources({ '/lib/a.crm': 'include ""' })),
		/\/lib\/a\.crm:1: expected include/)
	assert.throws(() => compile(code, sources({ '/lib/a.crm': 'x = 1\ny = ;' })),
		/\/lib\/a\.crm:2: Parse error/)
	assert.throws(() => compile(code + '\ny = ;', sources({ '/lib/a.crm': 'x = 1\n\n' })),
		/\/main\.crm:2: Parse error/)
	assert.throws(() => compile(code, sources({ '/lib/a.crm': 'x = 1\ny = \n' })),
		/\/lib\/a\.crm:2: Parse error/)
})

test('a block cannot start in one file and end in another', () => {
	const options = sources({ '/lib.crm': 'y = main(x) {\n    y = x;' })
	assert.throws(() => compile('include "lib.crm"\n}', options), /\/lib\.crm:2: Parse error/)
})

test('includes share file scope and reject duplicate definitions', () => {
	const options = sources({ '/a.crm': 'gain = 2', '/b.crm': 'gain = 3' })
	assert.throws(() => compile('include "a.crm"\ninclude "b.crm"', options), /ID assigned twice: gain/)
	assert.throws(() => compile('y = main(x) { # }\ninclude "a.crm"\ny = x;\n}', options),
		/only allowed at file scope/)
})

test('include remains a valid identifier and comments are ignored', () => {
	const code = 'include = 2\ny = main(x) { y = x * include; }'
	assert.deepEqual(compile('# include "missing.crm"\n' + code), compile(code))
})
