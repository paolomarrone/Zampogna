const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')

function bundle() {
	const dir = path.join(__dirname, '../lib')
	const library = {}
	for (const name of fs.readdirSync(dir).sort())
		if (name.endsWith('.crm'))
			library[name] = fs.readFileSync(path.join(dir, name), 'utf8')

	return esbuild.buildSync({
		entryPoints: [require.resolve('../src/zampogna')],
		bundle: true,
		globalName: 'zampogna',
		external: ['fs', 'path'],
		define: { ZAMPOGNA_LIB: JSON.stringify(library) },
		write: false
	}).outputFiles[0].text
}

if (require.main === module)
	fs.writeFileSync(path.join(__dirname, '../web/zampogna-web.js'), bundle())

module.exports = bundle
