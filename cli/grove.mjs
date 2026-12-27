#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { mkdir, lstat, writeFile } from 'node:fs/promises'
import { resolve, dirname, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { unzipSync } from 'fflate'

const origin = process.env.GROVE_ORIGIN || 'https://grove-ecru.vercel.app'
const usage = 'grove list [query] | inspect <name[@version]> | get <name[@version]> [directory] [--sha256 digest]  [--json]'
const version = '(0|[1-9][0-9]{0,5})'
const stable = new RegExp('^' + [version, version, version].join('\\.') + '$')
const validName = name => name.length <= 48 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name)

async function request(op, params, limit = 3000000) {
  const url = new URL('/api/grove', origin)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))
    throw Error('Use HTTPS or local development on loopback.')
  url.search = new URLSearchParams({op, ...params})
  const response = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(20000)})
  if (!response.ok) throw Error('Registry returned HTTP ' + response.status)
  const chunks = []
  let total = 0
  for await (const chunk of response.body) {
    total += chunk.length
    if (total > limit) throw Error('Response too large')
    chunks.push(chunk)
  }
  const bytes = Buffer.concat(chunks)
  return op === 'download' ? bytes : JSON.parse(bytes.toString())
}

function unpack(bytes, release) {
  const {manifest:m, sha256} = release
  if (bytes.length !== release.bytes || createHash('sha256').update(bytes).digest('hex') !== sha256)
    throw Error('Archive integrity check failed')
  const names = new Set(['grove.json', ...m.files])
  if (names.size !== m.files.length + 1 || m.files.length < 3 || m.files.length > 24 ||
      m.files.some(n => typeof n !== 'string' || n.length > 64 ||
        !/^[a-z0-9][a-z0-9_-]*\.(py|js|mjs|ts|json|txt|md|css|html)$/.test(n) ||
        /^(con|prn|aux|nul|com\d|lpt\d)\.|secret|credential|password|private|token/.test(n)))
    throw Error('Unsafe manifest')
  const files = unzipSync(bytes, {filter(entry) {
    if (!names.delete(entry.name) || entry.compression !== 0 || entry.size !== entry.originalSize ||
        entry.size > (entry.name === 'grove.json' ? 4096 : 65536)) throw Error('Unsafe archive member')
    return true
  }})
  if (names.size || !isDeepStrictEqual(JSON.parse(Buffer.from(files['grove.json']).toString()), m))
    throw Error('Archive differs from manifest')
  return files
}

async function save(dir, files) {
  const parent = dirname(dir)
  const parents = []
  for (let p = parent; dirname(p) !== p; p = dirname(p)) parents.unshift(p)
  for (const p of parents) {
    await mkdir(p).catch(error => { if (error.code !== 'EEXIST') throw error })
    if (!(await lstat(p)).isDirectory()) throw Error('Expected a physical directory: ' + p)
  }
  await mkdir(dir)
  for (const [name, data] of Object.entries(files))
    await writeFile(join(dir,name), data, {flag:'wx',mode:0o644})
}

async function main(args) {
  const json = args.includes('--json')
  const [command, target, destination, flag, hash, extra] = args.filter(a => a !== '--json')
  if (!command || command === '--help') return console.log(usage)
  if (command === 'list' && !destination) {
    const rows = await request('list',{q:target || ''})
    return console.log(json ? JSON.stringify(rows) : rows.map(({manifest:m}) =>
      [m.ref,m.runtime,m.summary].join('  ')).join('\n'))
  }
  const [name, pin, more] = (target || '').split('@')
  if (!['inspect','get','clone'].includes(command) || !validName(name) || more !== undefined ||
      (pin !== undefined && !stable.test(pin)) || extra || (command === 'inspect' && destination) ||
      (flag && (flag !== '--sha256' || !/^[a-f0-9]{64}$/.test(hash || ''))) || destination?.startsWith('-'))
    throw Error(usage)
  let ref = target
  if (!pin) {
    const rows = await request('list',{q:name})
    const versions = rows.map(r => r.manifest.ref).filter(r =>
      r.startsWith(name+'@') && stable.test(r.slice(name.length+1)))
    ref = versions.sort((a,b) => b.localeCompare(a,'en',{numeric:true}))[0]
    if (!ref) throw Error('No stable release for ' + name)
  }
  const release = await request('inspect',{ref})
  if (release.manifest.ref !== ref || release.manifest.format !== 'grove/v1' ||
      !/^[a-f0-9]{64}$/.test(release.sha256) || (hash && hash !== release.sha256))
    throw Error('Release or digest mismatch')
  if (command === 'inspect') return console.log(JSON.stringify(release,null,json ? 0 : 2))
  const dir = resolve(destination || name)
  const files = unpack(await request('download',{ref},262144),release)
  await save(dir,files)
  const result = {ref,directory:dir,sha256:release.sha256,runtime:release.manifest.runtime}
  console.log(json ? JSON.stringify(result) : ref + ' → ' + dir + '\nRuntime: ' + result.runtime)
}
main(process.argv.slice(2)).catch(error => {
  const message = error.code === 'EEXIST' ? 'Destination already exists' : error.message
  console.error(process.argv.slice(2).includes('--json') ? JSON.stringify({error:message}) : message)
  process.exitCode = 1
})
