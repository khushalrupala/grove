import { test } from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { spawn } from "node:child_process"
import { mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { zipSync } from "fflate"
import { digest } from "../src/store.js"

test("CLI resolves stable releases and refuses unsafe or conflicting writes", async t => {
  const cwd = mkdtempSync(join(realpathSync(tmpdir()), "grove-"))
  const manifest = JSON.parse(readFileSync("catalog/invoice/1.0.0/grove.json", "utf8"))
  const bundle: Record<string, Buffer> = {}
  for (const name of ["grove.json", ...manifest.files])
    bundle[name] = readFileSync("catalog/invoice/1.0.0/" + name)
  let zip = Buffer.from(zipSync(bundle, { level: 0 }))
  const release = { manifest, bytes: zip.length, sha256: digest(zip) }
  const server = createServer((req, res) => {
    const q = new URL(req.url!, "http://localhost").searchParams
    if (q.get("op") === "list") return res.end(JSON.stringify([release]))
    if (q.get("ref") !== manifest.ref) return res.writeHead(404).end()
    res.end(q.get("op") === "download" ? zip : JSON.stringify(release))
  })
  t.after(() => {
    server.close()
    rmSync(cwd, { recursive: true, force: true })
  })
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done))
  const address = server.address()
  assert.ok(address && typeof address === "object")
  const env = { GROVE_ORIGIN: "http://127.0.0.1:" + address.port }
  function run(...args: string[]) {
    return new Promise<number | null>((done, reject) => {
      const child = spawn(process.execPath, [resolve("cli/grove.mjs"), ...args], { cwd, env, stdio:"ignore" })
      child.on("error", reject)
      child.on("exit", done)
    })
  }
  assert.equal(await run("get", "invoice", "--json"), 0)
  assert.equal(await run("get", manifest.ref), 1)
  assert.equal(await run("get", "invoice@2.0.0"), 1)
  assert.equal(await run("get", "invoice", "bad", "--sha256", "0".repeat(64)), 1)
  symlinkSync("invoice", join(cwd, "link"))
  assert.equal(await run("clone", manifest.ref, "link/copy"), 1)
  zip = Buffer.from(zipSync({ ...bundle, "../outside.txt": Buffer.from("bad") }, {level:0}))
  release.sha256 = digest(zip)
  release.bytes = zip.length
  assert.equal(await run("get", manifest.ref, "unsafe"), 1)
  assert.deepEqual(readFileSync(join(cwd, "invoice/grove.json")), bundle["grove.json"])
})
