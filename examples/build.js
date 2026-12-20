const fs = require('node:fs')
const path = require('node:path')
const { parseArgs } = require('node:util')
const { compile, targets } = require('../src/zampogna')
const examples = Object.values(require('./index'))

function command({ file, entry, controls, initial }, target) {
	const args = ['node', 'src/zampogna-cli.js', '-t', target, '-i', entry]
	if (controls.length)
		args.push('-c', controls.join(','))
	const values = Object.entries(initial).map(([name, value]) => name + '=' + value)
	if (values.length)
		args.push('-V', values.join(','))
	args.push('-o', 'build/examples/' + entry, file)
	return args.join(' ')
}

function build({ file, entry, controls, initial }, target) {
	const filename = path.join(__dirname, '..', file)
	const source = fs.readFileSync(filename, 'utf8')
	const files = compile(source, entry, target, { filename, controls, initial })
	const dir = path.join('build', 'examples', entry, target)
	fs.mkdirSync(dir, { recursive: true })
	for (const { name, str } of files)
		fs.writeFileSync(path.join(dir, name), str)
	console.log(dir)
}

function main() {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			target: { type: 'string', short: 't' },
			list: { type: 'boolean' },
			print: { type: 'boolean' },
			help: { type: 'boolean', short: 'h' }
		}
	})
	if (values.help) {
		console.log('Usage: npm run examples -- [-t target] [--list | --print] [example or group ...]')
		console.log('--list shows names, --print shows the compiler commands without writing files.')
		console.log('Targets: ' + targets.join(', ') + ' (default: cpp)')
		return
	}

	if (values.list && values.print)
		throw new Error('Choose either --list or --print.')
	const target = values.target ?? 'cpp'
	if (!targets.includes(target))
		throw new Error('Unknown target ' + target + '. Choose from ' + targets.join(', '))

	const selected = new Set()
	for (const name of positionals) {
		const matches = examples.filter(e => e.entry === name || e.group === name)
		if (!matches.length)
			throw new Error('Unknown example or group ' + name + '. Use --list to see available names.')
		for (const example of matches)
			selected.add(example)
	}
	for (const example of selected.size ? selected : examples) {
		if (values.list)
			console.log(example.group, example.entry)
		else if (values.print)
			console.log(command(example, target))
		else
			build(example, target)
	}
}

try {
	main()
} catch (error) {
	console.error(error.message)
	process.exitCode = 1
}
