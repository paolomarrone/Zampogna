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

const parser = require('./grammar')

const directive = /^[ \t]*include[ \t]*["'<]/m
const includeLine = /^\s*include\s+("([^"]+)"|<([^<>]+)>)\s*;?\s*(?:#.*)?$/
const continuation = /^[^#]*\.\.\./
const EOF = 1 // Jison

const library = typeof ZAMPOGNA_LIB === 'undefined' ? null : ZAMPOGNA_LIB
const node = !library && typeof process !== 'undefined' && process.versions?.node

function sourceFiles({ filename, resolve, readFile, includePaths = [] }) {
	const fs = node && require('fs')
	const path = node && require('path')
	const disk = node && !resolve && !readFile
	if (disk && filename)
		filename = fs.existsSync(filename) ? fs.realpathSync(filename) : path.resolve(filename)

	const seen = new Set([filename])
	return { filename, local, search }

	function load(file, read) {
		if (file == null)
			return
		if (seen.has(file))
			return { file }
		const source = read(file)
		if (source == null)
			return
		if (typeof source !== 'string')
			throw new TypeError('readFile must return source text synchronously')
		seen.add(file)
		return { file, source }
	}

	function diskFile(dir, name) {
		const file = fs.realpathSync(path.resolve(dir, name))
		return load(file, () => fs.readFileSync(file, 'utf8'))
	}

	function local(from, name) {
		if (!from)
			throw new Error('include requires a source filename')
		if (disk)
			return diskFile(path.dirname(from), name)
		if (!resolve || !readFile)
			throw new Error('provide resolve and readFile to load includes')
		return load(resolve(from, name), readFile)
	}

	function search(name) {
		for (const dir of includePaths) {
			try {
				// A virtual resolver expects a filename inside the search directory.
				const found = disk ? diskFile(dir, name) : local(dir + '/.', name)
				if (found)
					return found
			} catch (err) {
				if (err.code !== 'ENOENT' && err.code !== 'ENOTDIR')
					throw err
			}
		}

		// The package and browser bundle both ship lib/*.crm.
		name = name.replace(/^(\.\/)+/, '')
		if (!/^[^/\\]+\.crm$/.test(name))
			return
		if (node)
			return diskFile(path.join(__dirname, '..', 'lib'), name)
		return load('<' + name + '>', () => library?.[name])
	}
}

function parseSource(code, options = {}) {
	const { includePaths = [] } = options
	if (!Array.isArray(includePaths) || includePaths.some(dir => typeof dir !== 'string' || !dir.trim() || dir.includes('\0')))
		throw new Error('Expected includePaths to be an array of directories')
	if (!directive.test(code))
		return parser.parse(code)

	const active = new Set()
	const stmts = []
	const files = sourceFiles(options)

	visit(files.filename, code)
	return { name: 'PROGRAM', stmts }

	function visit(file, source) {
		const label = file || '<input>'
		active.add(label)
		const lines = source.split(/\r\n?|\n/)
		let start = 0
		for (const [i, line] of lines.entries()) {
			if (!directive.test(line) || (i > start && continuation.test(lines[i - 1])))
				continue
			parse(label, lines, start, i)
			const next = include(file, line, label + ':' + (i + 1))
			if (next.source !== undefined)
				visit(next.file, next.source)
			start = i + 1
		}
		parse(label, lines, start, lines.length)
		active.delete(label)
	}

	function include(from, line, where) {
		const match = includeLine.exec(line)
		if (!match)
			throw new Error(where + ': expected include "file.crm" or include <file.crm> on its own line')
		const [, target, local, name] = match
		try {
			const found = local ? files.local(from, local) : files.search(name)
			if (!found)
				throw new Error('Source file not found')
			if (active.has(found.file))
				throw new Error('Circular include: ' + [...active, found.file].join(' -> '))
			return found
		} catch (err) {
			throw new Error(where + ': include ' + target + ': ' + err.message)
		}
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
