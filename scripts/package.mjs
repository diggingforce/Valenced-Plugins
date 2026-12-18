import { spawnSync } from 'node:child_process'
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs'
import { zipSync } from 'fflate'

function run(cmd, args) {
	const result = spawnSync(cmd, args, {
		stdio: 'inherit',
		windowsHide: true,
	})
	if (result.error) throw result.error
	if (result.status !== 0) process.exit(result.status ?? 1)
}

run('bun', ['run', 'lint:types'])
run('bun', ['run', 'build'])

mkdirSync('build/dist', { recursive: true })
for (const file of readdirSync('build/dist')) {
	if (file.endsWith('.zip')) rmSync(`build/dist/${file}`)
}

for (const folder of readdirSync('plugins', { withFileTypes: true })) {
	if (!folder.isDirectory()) continue
	const base = `plugins/${folder.name}/`
	const manifestPath = `${base}manifest.json`
	if (!existsSync(manifestPath)) continue

	const manifest = readFileSync(manifestPath)
	const { id, version, dist } = JSON.parse(manifest.toString('utf8'))
	if (!dist?.script) {
		throw new Error(`${folder.name}: missing dist.script in manifest.json`)
	}

	const bundle = `${base}build/js/index.js`
	if (!existsSync(bundle)) {
		throw new Error(`${folder.name}: missing built bundle at ${bundle}`)
	}

	const files = {
		'manifest.json': manifest,
		[dist.script]: readFileSync(bundle),
	}

	if (existsSync('LICENSE')) {
		files.LICENSE = readFileSync('LICENSE')
	}

	if (existsSync(`${base}assets`)) {
		for (const entry of readdirSync(`${base}assets`, {
			recursive: true,
			withFileTypes: true,
		})) {
			if (!entry.isFile()) continue
			const path = `${entry.parentPath}/${entry.name}`
			files[path.slice(base.length).replaceAll('\\', '/')] = readFileSync(path)
		}
	}

	const outFile = `build/dist/${id}@${version}.zip`
	writeFileSync(outFile, zipSync(files))
	console.log(`Packaged ${outFile}`)
}
