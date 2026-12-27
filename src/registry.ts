import { z } from "zod"
import { zipSync, unzipSync } from "fflate"
import { digest, Failure, read, update, type Store } from "./store.ts"

export const tool = z
  .string()
  .max(48)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
const version = "(?:0|[1-9][0-9]{0,5})"
const ref = z
  .string()
  .regex(new RegExp("^[a-z0-9-]+@" + [version, version, version].join("\\.") + "$"))
  .refine((value) => tool.safeParse(value.split("@")[0]).success)
const filename = z
  .string()
  .max(64)
  .regex(/^[a-z0-9][a-z0-9_-]*\.(py|js|mjs|ts|json|txt|md|css|html)$/)
  .refine(
    (name) =>
      !/^(con|prn|aux|nul|com\d|lpt\d)\.|secret|credential|password|private|token|\.env/i.test(
        name,
      ),
  )
const label = (size: number) =>
  z
    .string()
    .min(1)
    .max(size)
    .regex(/^[^\p{C}<>]+$/u)
export const manifest = z.strictObject({
  format: z.literal("grove/v1"),
  ref,
  summary: label(140),
  runtime: label(48),
  license: z.literal("MIT"),
  dependencies: z.array(z.string().regex(/^[a-zA-Z0-9_-]{1,48}@[0-9]+\.[0-9]+\.[0-9]+$/)).max(12),
  defaults: z.record(z.string(), z.json()),
  entrypoint: filename,
  example: filename,
  test: filename,
  files: z.array(filename).min(3).max(24),
})
export type Manifest = z.infer<typeof manifest>
export type Release = { manifest: Manifest; commit: string; sha256: string; bytes: number }
type Entry = { owner: string; release: Release }
const catalog = "registry/index.json"
const input = z.strictObject({
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  files: z.record(filename, z.string()),
})
const sensitive =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:AKIA|ASIA)[A-Z0-9]{16}|(?:gh[pousr]_|github_pat_|sk-|re_|grove_)[\w.-]{20,}|(?:password|api[_-]?key|secret|access[_-]?token)["']?\s*[:=]\s*["']?[\w+/-]{8,}/i

function pack(value: unknown) {
  const { commit, files } = input.parse(value)
  if (!files["grove.json"] || Buffer.byteLength(files["grove.json"]) > 4096)
    throw new Failure(400, "Expected a manifest up to 4 KiB.")
  let raw
  try {
    raw = JSON.parse(files["grove.json"])
  } catch {
    throw new Failure(400, "Missing or malformed grove.json.")
  }
  const m = manifest.parse(raw)
  const names = ["grove.json", ...m.files]
  if (
    new Set(names).size !== names.length ||
    Object.keys(files).length !== names.length ||
    ![m.entrypoint, m.example, m.test].every((n) => m.files.includes(n)) ||
    new Set([m.entrypoint, m.example, m.test]).size !== 3 ||
    !names.every((n) => Object.hasOwn(files, n))
  )
    throw new Failure(400, "Files must match the manifest exactly.")
  const bundle: Record<string, Uint8Array> = {}
  for (const name of names) {
    const text = files[name]
    if (
      Buffer.byteLength(text) > 65536 ||
      !text.trim() ||
      text.includes("\0") ||
      sensitive.test(text) ||
      Buffer.from(text).toString() !== text
    )
      throw new Failure(400, "Unsafe, empty or oversized source file.")
    bundle[name] = Buffer.from(text)
  }
  const zip = Buffer.from(zipSync(bundle, { level: 0, mtime: new Date(2000, 0, 1) }))
  if (zip.length > 262144) throw new Failure(413, "Package exceeds 256 KiB.")
  return { zip, release: { manifest: m, commit, sha256: digest(zip), bytes: zip.length } }
}

export async function publish(store: Store, owner: string, scope: string, payload: unknown) {
  const { zip, release } = pack(payload)
  const name = release.manifest.ref.split("@")[0]
  if (name !== scope) throw new Failure(403, "Token is scoped to another tool.")
  function append(rows: Entry[] = []) {
    for (const item of rows) {
      const key = item.release.manifest.ref
      if (key.startsWith(name + "@") && item.owner !== owner)
        throw new Failure(403, "Name already owned.")
      if (key === release.manifest.ref) throw new Failure(409, "Version already published.")
    }
    if (rows.length >= 400) throw new Failure(409, "Registry capacity reached.")
    return [...rows, { owner, release }]
  }
  append(await read<Entry[]>(store, catalog))
  const key = "packages/" + release.sha256
  if (!(await store.put(key, zip))) await download(store, release)
  await update<Entry[]>(store, catalog, append)
  return release
}

export async function list(store: Store, query = "") {
  const rows = (await read<Entry[]>(store, catalog)) ?? []
  return rows
    .map((row) => row.release)
    .filter(({ manifest: m }) =>
      [m.ref, m.summary, m.runtime].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => b.manifest.ref.localeCompare(a.manifest.ref, "en", { numeric: true }))
}

export async function inspect(store: Store, name: string) {
  const pin = ref.parse(name)
  const release = (await list(store)).find((r) => r.manifest.ref === pin)
  if (!release) throw new Failure(404, "Release not found.")
  return release
}

export async function download(store: Store, release: Release) {
  const item = await store.get("packages/" + release.sha256)
  if (!item || digest(item.bytes) !== release.sha256)
    throw new Failure(503, "Package integrity check failed.")
  return item.bytes
}

export async function source(store: Store, release: Release) {
  return Object.fromEntries(
    Object.entries(unzipSync(await download(store, release))).map(([name, data]) => [
      name,
      Buffer.from(data).toString(),
    ]),
  )
}
