import { createServer } from "node:http"
import { randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  cpSync,
} from "node:fs"
import { disk } from "./disk.ts"
import { seed, curated } from "../src/examples.ts"
import { handle } from "../src/http.ts"
import type { Config } from "../src/auth.ts"

if (process.env.VERCEL || process.env.NODE_ENV === "production") throw Error("Local mode only")
const root = process.env.NODE_ENV === "test" ? process.env.GROVE_TEST_DIR! : ".grove"
mkdirSync(root, { recursive: true, mode: 0o700 })
const key = root + "/secret"
if (!existsSync(key))
  writeFileSync(key, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" })
const store = disk(root)
const port = Number(process.env.PORT ?? 3210)
const origin = "http://127.0.0.1:" + port
const config: Config = {
  store,
  origin,
  secret: readFileSync(key, "utf8"),
  async mail(_address, link) {
    writeFileSync(root + "/mail.txt", link + "\n", { mode: 0o600 })
    console.log("Local verification link written to .grove/mail.txt")
  },
}
if (!existsSync(root + "/registry/index.json")) {
  const tmp = mkdtempSync(root + "/seed-")
  try {
    for (const name of curated)
      cpSync("catalog/" + name, tmp + "/" + name, {
        recursive: true,
        filter: (p) => !p.includes("__pycache__"),
      })
    const git = (...args: string[]) =>
      execFileSync("git", args, {
        cwd: tmp,
        env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" },
      })
        .toString()
        .trim()
    git("init", "-q", "--template=")
    git("add", "--all")
    git(
      "-c",
      "user.name=Grove",
      "-c",
      "user.email=local@example.invalid",
      "commit",
      "-qm",
      "Local examples",
    )
    await seed(store, git("rev-parse", "HEAD"))
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
const assets = new Map([
  ["/", "text/html"],
  ["/app.js", "text/javascript"],
  ["/style.css", "text/css"],
  ["/mark.svg", "image/svg+xml"],
])
createServer(async (req, res) => {
  try {
    if (req.headers.host !== new URL(origin).host) {
      res.writeHead(403).end()
      return
    }
    const url = new URL(req.url!, origin)
    if (assets.has(url.pathname)) {
      res.writeHead(200, {
        "Content-Type": assets.get(url.pathname) + "; charset=utf-8",
        "Referrer-Policy": "no-referrer",
      })
      res.end(readFileSync("dist" + (url.pathname === "/" ? "/index.html" : url.pathname)))
      return
    }
    if (url.pathname !== "/api/grove") {
      res.writeHead(404).end()
      return
    }
    const parts: Buffer[] = []
    let length = 0
    for await (const chunk of req) {
      if ((length += chunk.length) > 524288) {
        res.writeHead(413).end()
        return
      }
      parts.push(chunk)
    }
    const response = await handle(
      new Request(url, {
        method: req.method,
        headers: req.headers as HeadersInit,
        body: parts.length ? Buffer.concat(parts) : undefined,
      }),
      config,
    )
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch {
    res.writeHead(500).end()
  }
}).listen(port, "127.0.0.1", () => console.log("Grove at " + origin))
