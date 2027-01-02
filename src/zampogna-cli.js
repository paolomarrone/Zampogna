#!/usr/bin/env node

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
const { parseArgs } = require('node:util')
const { compile, targets } = require('./zampogna')
const { passes: availablePasses } = require('./optimize')
const { version } = require('../package.json')

const usage = [
	'Usage: zampogna [options] input_file',
	'',
	'Options:',
	'  -i, --initial-block <name>    Initial block name (required)',
	'  -c, --controls <ids>          Control inputs, comma-separated',
	'  -V, --initial-values <pairs>  Initial values, comma-separated key=value pairs',
	'  -I, --include-path <dir>      Search directory for <file.crm> (repeatable)',
	'  -B, --bindings <pairs>        Function bindings, comma-separated name=symbol pairs',
	'  -H, --headers <files>         C or C++ headers, comma-separated',
	'  -O, --optimizations <list>    Comma-separated passes, all (default) or none',
	'  -t, --target <lang>           Output target (default: cpp)',
	'  -o, --output <folder>         Output folder (default: build)',
	'  -d, --debug <bool>            Debug mode: true/false (default: false)',
	'  -h, --help                    Show this help',
	'  -v, --version                 Show version',
	'',
	'Supported targets: ' + targets.join(', '),
	'Optimization passes: ' + availablePasses.join(', ')
].join('\n')

const options = {
	'initial-block':  { short: 'i', type: 'string' },
	controls:         { short: 'c', type: 'string' },
	'initial-values': { short: 'V', type: 'string' },
	'include-path':   { short: 'I', type: 'string', multiple: true },
	bindings:         { short: 'B', type: 'string', multiple: true },
	headers:          { short: 'H', type: 'string', multiple: true },
	optimizations:    { short: 'O', type: 'string' },
	target:           { short: 't', type: 'string' },
	output:           { short: 'o', type: 'string' },
	debug:            { short: 'd', type: 'string' },
	help:             { short: 'h', type: 'boolean' },
	version:          { short: 'v', type: 'boolean' }
}

function list(value) {
	return value ? value.split(',') : []
}

function pairs(value, label) {
	const result = Object.create(null)
	for (const entry of list(value)) {
		const [name, text, extra] = entry.split('=')
		if (!name || !text || extra !== undefined)
			throw new Error('Bad syntax in ' + label + 's. Use key=value pairs.')
		if (Object.hasOwn(result, name))
			throw new Error('Duplicate ' + label + ': ' + name)
		result[name] = text
	}
	return result
}

function main() {
	const { values, positionals } = parseArgs({ options, allowPositionals: true })
	if (values.help)
		return console.log(usage)
	if (values.version)
		return console.log(version)

	const entry    = values['initial-block']
	const target   = values.target ?? 'cpp'
	const filename = positionals[0]
	const passes   = values.optimizations ?? 'all'

	if (positionals.length !== 1)
		throw new Error('Expected one input file. See --help.')
	if (!entry)
		throw new Error('Specify the initial block with -i.')
	if (!targets.includes(target))
		throw new Error('Unsupported target: ' + target + '. Choose among: ' + targets.join(', '))

	const source = fs.readFileSync(filename, 'utf8')
	const files = compile(source, entry, target, {
		filename,
		controls:      list(values.controls),
		initial:       pairs(values['initial-values'], 'initial value'),
		includePaths:  values['include-path'],
		bindings:      pairs(values.bindings?.join(','), 'binding'),
		headers:       list(values.headers?.join(',')),
		optimizations: passes === 'all' ? true : passes === 'none' ? false : list(passes),
		debug:         values.debug?.toLowerCase() === 'true'
	})

	const dir = path.join(values.output ?? 'build', target)
	fs.mkdirSync(dir, { recursive: true })
	for (const { name, str } of files)
		fs.writeFileSync(path.join(dir, name), str)
}

try {
	main()
} catch (error) {
	const syntax = error.code?.startsWith('ERR_PARSE_ARGS_')
	console.error(syntax ? 'Bad syntax. ' + error.message : error.message)
	process.exitCode = 1
}
