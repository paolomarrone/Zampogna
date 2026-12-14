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

const zampogna = require('./zampogna')
const { passes } = require('./optimize')
const package_info = require('../package.json')

const fs = require('fs')
const path = require('path')

const supported_target_languages = ["C", "cpp", "VST2", "yaaaeapa", "MATLAB", "js", "d"]
const usage = [
	"Usage: zampogna [options] input_file",
	"",
	"Options:",
	"  -i, --initial-block <name>    Initial block name (required)",
	"  -c, --controls <ids>          Control inputs, comma-separated",
	"  -V, --initial-values <pairs>  Initial values, comma-separated key=value pairs",
	"  -I, --include-path <dir>      Search directory for <file.crm> (repeatable)",
	"  -B, --bindings <pairs>        Function bindings, comma-separated name=symbol pairs",
	"  -H, --headers <files>         C or C++ headers, comma-separated",
	"  -O, --optimizations <list>    Comma-separated passes, all (default) or none",
	"  -t, --target <lang>           Target language (default: cpp)",
	"  -o, --output <folder>         Output folder (default: build)",
	"  -d, --debug <bool>            Debug mode: true/false (default: false)",
	"  -h, --help                    Show this help",
	"  -v, --version                 Show version",
	"",
	"Supported targets: " + supported_target_languages.join(", "),
	"Optimization passes: " + passes.join(", ")
].join("\n")

let options = {
	"-i": "",
	"-t": "cpp",
	"-o": "build",
	"-d": "false",
	"-c": "",
	"-V": "",
	"-I": [],
	"-O": "all",
	"-B": "",
	"-H": ""
}
const long_options = {
	"--initial-block": "-i",
	"--controls": "-c",
	"--initial-values": "-V",
	"--include-path": "-I",
	"--bindings": "-B",
	"--headers": "-H",
	"--optimizations": "-O",
	"--target": "-t",
	"--output": "-o",
	"--debug": "-d"
}
const help_options = new Set(["-h", "--help"])
const version_options = new Set(["-v", "--version"])
let filename

const args = process.argv.slice(2)

if (args.some(arg => help_options.has(arg))) {
	console.log(usage)
	process.exit(0)
}
if (args.some(arg => version_options.has(arg))) {
	console.log(package_info.version)
	process.exit(0)
}

for (let a = 0; a < args.length; a++) {
	const arg = args[a]
	if (arg.startsWith('-I') && arg.length > 2) {
		options['-I'].push(arg.slice(2))
		continue
	}
	const option = long_options[arg] || arg
	if (options.hasOwnProperty(option)) {
		const value = args[a + 1]
		const next_option = long_options[value] || value
		if (value === undefined || value.startsWith('-I') || options.hasOwnProperty(next_option))
			throw new Error("Bad syntax. " + usage);
		if (option === '-I')
			options[option].push(value)
		else if ((option === '-B' || option === '-H') && options[option])
			options[option] += ',' + value
		else
			options[option] = value
		a++
	}
	else {
		if (arg.startsWith('-'))
			throw new Error("Bad syntax. " + usage)
		filename = arg
	}
}

if (!filename)
	throw new Error("No input file. " + usage);
if (options["-i"] === "")
	throw new Error("Specify the initial_block. " + usage);

if (!supported_target_languages.includes(options["-t"]))
	throw new Error(options["-t"] + " is not a supported target language. Choose among: " + supported_target_languages.join(", "))

function pairs(value, label) {
	const result = Object.create(null)
	for (const entry of value ? value.split(',') : []) {
		const pair = entry.split('=')
		if (pair.length !== 2 || pair[0] === '' || pair[1] === '')
			throw new Error("Bad syntax in " + label + "s. Use key=value pairs. " + usage)
		if (Object.hasOwn(result, pair[0]))
			throw new Error("Duplicate " + label + ": " + pair[0])
		result[pair[0]] = pair[1]
	}
	return result
}

const debug = options["-d"].toLowerCase() === "true"
const controls = options['-c'] ? options['-c'].split(',') : []
const initial = pairs(options['-V'], 'initial value')
const bindings = pairs(options['-B'], 'binding')
const headers = options['-H'] ? options['-H'].split(',') : []
const optimizations = options['-O'] === 'all' ? undefined
	: options['-O'] === 'none' ? [] : options['-O'].split(',')
const code = fs.readFileSync(filename, 'utf8')
const files = zampogna.compile(code, options['-i'], options['-t'], {
	filename, controls, initial, bindings, headers, optimizations, includePaths: options['-I'], debug
})

const output_dir = path.normalize(path.join(options['-o'], options["-t"]))
fs.mkdirSync(output_dir, { recursive: true })
files.forEach(f => fs.writeFileSync(path.normalize(path.join(output_dir, f.name)), f.str))
