const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const templates = require('../src/templates')

// The browser only needs the functions exported by templates.js.
const precompileTemplates = {
	name: 'templates',
	setup(build) {
		const contents = Object.keys(templates).sort()
			.map(key => `exports[${JSON.stringify(key)}] = ${templates[key]}`)
			.join('\n')

		build.onLoad({ filter: /templates\.js$/ }, args => {
			if (args.path === require.resolve('../src/templates'))
				return { contents }
		})
	}
}

async function bundle() {
	const dir = path.join(__dirname, '../lib')
	const library = {}
	for (const name of fs.readdirSync(dir).sort())
		if (name.endsWith('.crm'))
			library[name] = fs.readFileSync(path.join(dir, name), 'utf8')

	const result = await esbuild.build({
		entryPoints: [require.resolve('../src/zampogna')],
		plugins: [precompileTemplates],
		bundle: true,
		minifySyntax: true,
		minifyIdentifiers: true,
		globalName: 'zampogna',
		external: ['fs', 'path'],
		define: { ZAMPOGNA_LIB: JSON.stringify(library) },
		write: false
	})
	return result.outputFiles[0].text
}

if (require.main === module)
	bundle().then(source => fs.writeFileSync(path.join(__dirname, '../web/zampogna-web.js'), source))

module.exports = bundle
