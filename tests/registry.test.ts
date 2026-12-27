import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { digest, type ObjectValue, type Store } from "../src/store.ts"
import { publish, list, source, download } from "../src/registry.ts"
import { storage } from "../src/neon.ts"
import { handle } from "../src/http.ts"
import { access, limit, type Config } from "../src/auth.ts"

class Fake implements Store {
  values = new Map<string, ObjectValue>()
  async get(key: string) {
    return this.values.get(key)
  }
  async put(key: string, bytes: Buffer, tag?: string) {
    if (this.values.get(key)?.tag !== tag) return false
    this.values.set(key, { bytes, tag: digest(bytes) })
    return true
  }
}
const read = (name: string) => readFileSync("catalog/invoice/1.0.0/" + name, "utf8")
function fixture(ref = "invoice@1.0.0") {
  const m = JSON.parse(read("grove.json"))
  const files: Record<string, string> = Object.fromEntries(
    m.files.map((name: string) => [name, read(name)]),
  )
  files["grove.json"] = JSON.stringify({ ...m, ref })
  return { files, commit: "a".repeat(40) }
}
test("two publishers cannot both claim a namespace, even across versions", async () => {
  const meta = new Fake(),
    objects = new Fake(),
    store = storage(meta, objects)
  const outcomes = await Promise.allSettled(
    ["alice", "bob"].map((owner, i) =>
      publish(store, owner, "invoice", fixture("invoice@1.0." + i)),
    ),
  )
  assert.equal(outcomes.filter((r) => r.status === "fulfilled").length, 1)
  assert.equal((await list(store)).length, 1)
  const i = outcomes.findIndex((r) => r.status === "fulfilled")
  const owner = i === 0 ? "alice" : "bob"
  const release = (await list(store))[0]
  await assert.rejects(publish(store, owner, "invoice", fixture(release.manifest.ref)), {
    status: 409,
  })
  await publish(store, owner, "invoice", fixture("invoice@2.0.0"))
  assert.equal((await list(store))[0].manifest.ref, "invoice@2.0.0")
  assert.equal((await source(store, release))["invoice.py"], read("invoice.py"))
  assert.ok([...objects.values.keys()].every((k) => k.startsWith("packages/")))
  assert.deepEqual([...meta.values.keys()], ["registry/index.json"])
  assert.ok(!JSON.stringify(await list(store)).includes(owner))
  objects.values.get("packages/" + release.sha256)!.bytes.fill(0)
  await assert.rejects(download(store, release), { status: 503 })
})
test("reject malformed refs, unlisted files, secrets, traversal and oversize before writes", async () => {
  const store = new Fake()
  const bad = [
    "invoice@1.0.0@2.0.0",
    "invoice@latest",
    "invoice@01.0.0",
    "invoice@<svg>@1.0.0",
    "../invoice@1.0.0",
  ].map(fixture)
  for (const [name, data] of [
    ["unlisted.txt", "extra"],
    ["../evil.py", "test"],
    [".env", "x"],
    ["invoice.py", "x".repeat(65537)],
    ["layout.txt", "-----BEGIN PRIVATE KEY-----"],
  ]) {
    const f = fixture()
    f.files[name] = data
    bad.push(f)
  }
  for (const f of bad) await assert.rejects(publish(store, "a", "invoice", f))
  assert.equal(store.values.size, 0)
})
test("missing production settings fail closed and browser requests require origin", async () => {
  const c: Config = {
    origin: "https://grove.invalid",
    store: new Fake(),
    secret: "x",
    async mail() {
      assert.fail()
    },
  }
  const req = new Request(c.origin + "/api/grove?op=register", {
    method: "POST",
    headers: { origin: "https://other.invalid" },
  })
  assert.equal((await handle(req, c)).status, 403)
  const server = (await import("../api/grove.ts")).default
  const old = process.env.GROVE_ORIGIN
  delete process.env.GROVE_ORIGIN
  try {
    assert.equal((await server.fetch(req)).status, 503)
  } finally {
    if (old) process.env.GROVE_ORIGIN = old
  }
})
test("grants expire and rate limits reject excess attempts", async () => {
  const c: Config = {
    origin: "https://grove.invalid",
    store: new Fake(),
    secret: "test",
    async mail() {},
  }
  const id = "1".repeat(64),
    token = id + "." + "2".repeat(64)
  const expired = { hash: digest(token), until: Date.now() - 1 }
  await c.store.put(
    "private/users/" + id,
    Buffer.from(JSON.stringify({ session: expired, cli: expired })),
  )
  for (const cli of [true, false]) await assert.rejects(access(c, token, cli), { status: 401 })
  await limit(c, "test", 1)
  await assert.rejects(limit(c, "test", 1), { status: 429 })
})
