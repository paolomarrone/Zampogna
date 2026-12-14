/*
	Copyright (C) 2021-2026 Orastron Srl

	Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is
	hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

	THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE
	INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE
	FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
	LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
	ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

	Author: Paolo Marrone
*/

'use strict'

const fs = require('node:fs')
const path = require('node:path')
const doT = require('dot')

const root = path.join(__dirname, 'templates')
const settings = { ...doT.templateSettings, strip: false, selfcontained: true }

function compile(filename) {
	const source = fs.readFileSync(filename, 'utf8').replace(/\r\n?/g, '\n')
	// A line containing only a loop or conditional emits no whitespace.
	const text = source.replace(/^[ \t]*(\{\{[?~][^{}\n]*\}\})[ \t]*\n/gm, '$1')
	return doT.template(text, settings)
}

for (const target of fs.readdirSync(root, { withFileTypes: true })) {
	if (!target.isDirectory())
		continue
	const dir = path.join(root, target.name)
	for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
		if (!file.isFile() || !file.name.endsWith('.tmpl'))
			continue
		const key = target.name + '/' + path.basename(file.name, '.tmpl')
		exports[key] = compile(path.join(dir, file.name))
	}
}
