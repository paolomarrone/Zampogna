const test = require('node:test')
const { execFileSync, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { compile } = require('../src/zampogna')

// Exercise the generated ABI, including conversions at parameter writes and
// the distinction between an exact int default and the float audio buffers.
const source = `int a, int b, bool active = probe(int x, int n, bool on) {
	a = delay1(n) % 10
	b = if (on) {
		b = (x / (-1)) % 10
	} else {
		b = n % 10
	}
	active = on && bool(n)
}`

for (const [target, compiler, standard] of [['C', 'cc', 'c11'], ['cpp', 'c++', 'c++11']]) {
	test(target + ' preserves typed controls, state and integer arithmetic', t => {
		if (spawnSync(compiler, ['--version']).error?.code === 'ENOENT')
			return t.skip(compiler + ' unavailable')

		const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'zampogna-'))
		t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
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
		assert(b[0] == (i == 0 ? -8 : -2) && b[1] == (i == 0 ? -9 : -2));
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
