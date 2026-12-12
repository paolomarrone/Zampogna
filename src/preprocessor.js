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

const directive = /^[ \t]*include[ \t]*["']/m
const node = typeof process !== 'undefined' && process.versions?.node
const EOF = 1 // Jison

function parseSource(parser, code, { filename, resolve, readFile } = {}) {
	if (!directive.test(code))
		return parser.parse(code)

	if (node && filename && !resolve && !readFile) {
		const path = require('path')
		const fs = require('fs')
		filename = fs.existsSync(filename) ? fs.realpathSync(filename) : path.resolve(filename)
		resolve = (from, name) => fs.realpathSync(path.resolve(path.dirname(from), name))
		readFile = file => fs.readFileSync(file, 'utf8')
	}

	const active = new Set()
	const done = new Set()
	const stmts = []

	visit(filename || '<input>', code)
	return { name: 'PROGRAM', stmts }

	function visit(file, source) {
		active.add(file)
		const lines = source.split(/\r\n?|\n/)
		let start = 0
		for (const [i, line] of lines.entries()) {
			if (!directive.test(line))
				continue
			parse(file, lines, start, i)
			include(file, line, i + 1)
			start = i + 1
		}
		parse(file, lines, start, lines.length)
		active.delete(file)
		done.add(file)
	}

	function include(from, line, number) {
		const where = from + ':' + number
		const match = /^\s*include\s+"([^"]+)"\s*;?\s*(?:#.*)?$/.exec(line)
		if (!match)
			throw new Error(where + ': expected include "file.crm" on its own line')
		if (!filename)
			throw new Error(where + ': include requires a source filename')
		if (!resolve || !readFile)
			throw new Error(where + ': provide resolve and readFile to load includes')

		const name = match[1]
		let file, source
		try {
			file = resolve(from, name)
			if (active.has(file))
				throw new Error('Circular include: ' + [...active, file].join(' -> '))
			if (done.has(file))
				return
			source = readFile(file)
			if (typeof source !== 'string')
				throw new Error('Source file not found')
		} catch (err) {
			throw new Error(where + ': include "' + name + '": ' + err.message)
		}
		visit(file, source)
	}

	// Each include separates complete top-level statements.
	function parse(file, lines, start, end) {
		if (start === end)
			return
		try {
			const part = parser.parse(lines.slice(start, end).join('\n'))
			stmts.push(...part.stmts)
		} catch (err) {
			if (end < lines.length && err.hash?.token === EOF)
				throw new Error(file + ':' + (end + 1) + ': include is only allowed at file scope')
			err.message = err.message.replace(/^(.+) on line (\d+)/,
				(_, message, line) => file + ':' + (start + Number(line)) + ': ' + message)
			throw err
		}
	}
}

exports.parseSource = parseSource
