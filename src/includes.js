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

const parser = require('./parser')
const { err } = require('./semantics')

// Jison shares the lexer through the parser prototype. Only allocate
// character ranges when the caller asks for source locations.
const located = new parser.Parser()
located.lexer = Object.create(located.lexer)
located.lexer.options = { ...located.lexer.options, ranges: true }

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
		const label = '<' + name + '>'
		if (!node)
			return load(label, () => library?.[name])
		// Keep the disk identity for deduplication and the portable name for diagnostics.
		return { ...diskFile(path.join(__dirname, '..', 'lib'), name), label }
	}
}

// Jison reports token names from the grammar. Show the spelling from the file.
function syntaxMessage(error) {
	const { token, text } = error.hash
	switch (token) {
		case 'INCLUDE':
			return 'include is only allowed at file scope on its own line'
		case 'NEWLINE':
			return 'unexpected end of line'
		case 1: // Jison EOF
			return 'unexpected end of input'
		case null:
			// Keep the lexer's excerpt and caret for unrecognized characters.
			return error.message.replace(/^[^\n]*/, 'unrecognized input')
		case undefined:
			return error.message // The include lexer supplies its own diagnostic.
		default:
			return 'unexpected ' + JSON.stringify(text)
	}
}

function parseSource(source, filename = '<input>', files) {
	try {
		if (!files)
			return parser.parse(source, filename)
		files.set(filename, source)
		return located.parse(source, filename)
	} catch (error) {
		if (!error.hash)
			throw error
		const { token, line, loc } = error.hash
		// Jison counts a newline before reporting it.
		const at = token === 'NEWLINE' ? loc.last_line : line + 1
		err(syntaxMessage(error), { file: filename, line: at }, error)
	}
}

function expandIncludes(tree, options = {}, sources) {
	const { includePaths = [] } = options
	if (!Array.isArray(includePaths) || includePaths.some(dir => typeof dir !== 'string' || !dir.trim() || dir.includes('\0')))
		throw new Error('Expected includePaths to be an array of directories')
	if (!tree.stmts.some(stmt => stmt.name === 'INCLUDE'))
		return

	const files = sourceFiles(options)
	const active = new Map()
	const stmts = []
	visit(files.filename, options.filename || '<input>', tree)
	tree.stmts = stmts

	function visit(file, label, program) {
		active.set(file, label)
		for (const stmt of program.stmts) {
			if (stmt.name !== 'INCLUDE') {
				stmts.push(stmt)
				continue
			}
			const next = include(file, label, stmt)
			if (next.source !== undefined) {
				const name = next.label || next.file
				visit(next.file, name, parseSource(next.source, name, sources))
			}
		}
		active.delete(file)
	}

	function include(from, label, { path, local, line }) {
		try {
			const found = local ? files.local(from, path) : files.search(path)
			if (!found)
				throw new Error('source file not found')
			if (active.has(found.file))
				throw new Error('circular include: ' + [...active.values(), active.get(found.file)].join(' -> '))
			return found
		} catch (error) {
			const target = local ? '"' + path + '"' : '<' + path + '>'
			const reason = error.code === 'ENOENT' ? 'source file not found' : error.message
			err('include ' + target + ': ' + reason, { file: label, line })
		}
	}
}

module.exports = { parseSource, expandIncludes }
