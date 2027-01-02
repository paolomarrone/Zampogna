const test = require('node:test')
const { execFileSync, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { compile } = require('../src/zampogna')
const examples = require('../examples')
const { compile: compileExample } = require('./processor')

// Exercise the generated ABI, including conversions at parameter writes and
// the distinction between an exact int default and the float audio buffers.
const source = `int a, int b, bool active = probe(int x, int n, bool on) {
	a = delay1(n) % 10
	b = if (on) {
		b = (x / (-2)) % 10
	} else {
		b = n % 10
	}
	active = on && bool(n)
}`

function tempDir(t) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zampogna-'))
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
	return dir
}

const hasC   = spawnSync('cc', ['--version']).error?.code !== 'ENOENT'
const hasCpp = spawnSync('c++', ['--version']).error?.code !== 'ENOENT'

for (const [target, compiler, standard] of [['C', 'cc', 'c11'], ['cpp', 'c++', 'c++11']]) {
	const skip = target === 'C' ? !hasC : !hasCpp
	test(target + ' syntax checks for all examples', { skip }, t => {
		const cwd = tempDir(t)
		const sources = []
		const headers = []
		for (const example of Object.values(examples)) {
			for (const { name, str } of compileExample(example, target)) {
				fs.writeFileSync(path.join(cwd, name), str)
				if (name.endsWith('.h'))
					headers.push('#include "' + name + '"')
				else
					sources.push(name)
			}
		}
		execFileSync(compiler, ['-std=' + standard, '-fsyntax-only', ...sources], { cwd })
		if (target === 'C' && hasCpp)
			execFileSync('c++', ['-std=c++11', '-xc++', '-fsyntax-only', '-'], { cwd, input: headers.join('\n') })
	})

	test(target + ' preserves typed controls, state and integer arithmetic', { skip }, t => {
		const cwd = tempDir(t)
		const c = target === 'C'
		const driver = `#include <assert.h>
#include "probe.h"

int main(void) {
	probe p;
	${c ? 'probe_init(&p); probe_set_sample_rate(&p, 48000);' : 'p.setSampleRate(48000);'}
	float x[] = { -2147483648.0f, 19.9f };
	float a[2], b[2], active[2];
	for (int i = 0; i < 3; i++) {
		if (i == 1) {
			${c ? 'probe_set_parameter(&p, probe_param_n, -2.75f);' : 'p.setn(-2.75f);'}
			${c ? 'probe_set_parameter(&p, probe_param_on, 0);' : 'p.seton(0);'}
		}
		if (i == 2)
			${c ? 'probe_reset(&p);' : 'p.reset();'}
		${c ? 'probe_process(&p, ' : 'p.process('}x, a, b, active, 2);
		assert(a[0] == 7 && a[1] == (i == 0 ? 7 : -2));
		assert(b[0] == (i == 0 ? 4 : -2) && b[1] == (i == 0 ? -9 : -2));
		assert(active[0] == (i == 0) && active[1] == active[0]);
	}
	return 0;
}
`
		const main = c ? 'main.c' : 'main.cpp'
		const binary = path.join(cwd, 'run')
		fs.writeFileSync(path.join(cwd, main), driver)
		for (const optimizations of [false, true]) {
			const files = compile(source, 'probe', target, {
				controls: ['n', 'on'], initial: { n: 16777217, on: true }, optimizations
			})
			for (const file of files)
				fs.writeFileSync(path.join(cwd, file.name), file.str)
			execFileSync(compiler, ['-std=' + standard, '-O2', main, files[1].name, '-o', binary], { cwd })
			execFileSync(binary, [], { cwd })
		}
	})
}
