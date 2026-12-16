import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = new URL('../dist/', import.meta.url)
const worker = await readFile(new URL('service-worker.js', import.meta.url), 'utf8')
const directory = fileURLToPath(dist)
const paths = (await readdir(directory, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile() && entry.name !== 'sw.js')
  .map(entry => relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .sort()

const assets = await Promise.all(paths.map(async path => {
  const bytes = await readFile(new URL(path, dist))
  return [path, 'sha256-' + createHash('sha256').update(bytes).digest('base64')]
}))
const version = createHash('sha256').update(JSON.stringify(assets)).update(worker).digest('hex')
await writeFile(new URL('sw.js', dist),
  'const release = ' + JSON.stringify({ version, assets }) + '\n' + worker)
