import { ZodError } from "zod"
import * as auth from "./auth.js"
import { download, inspect, list, publish, source } from "./registry.js"
import { Failure } from "./store.js"

async function body(req: Request) {
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new Failure(415, "JSON required.")
  const bytes = await req.arrayBuffer()
  if (bytes.byteLength > 524288) throw new Failure(413, "Request too large.")
  try {
    return JSON.parse(Buffer.from(bytes).toString()) as unknown
  } catch {
    throw new Failure(400, "Invalid JSON.")
  }
}

async function route(req: Request, c: auth.Config) {
  const q = new URL(req.url).searchParams
  const op = q.get("op")
  const local = c.origin.startsWith("http://127.0.0.1:")
  const key = local ? "grove" : "__Host-grove"
  const session =
    req.headers
      .get("cookie")
      ?.split(/;\s*/)
      .find((s) => s.startsWith(key + "="))
      ?.slice(key.length + 1) ?? ""
  const json = Response.json.bind(Response)
  function cookie(token: string) {
    return json(
      { ok: true },
      {
        headers: {
          "Set-Cookie":
            key +
            "=" +
            token +
            "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
            (token ? 43200 : 0) +
            (local ? "" : "; Secure"),
        },
      },
    )
  }
  if (req.method === "GET") {
    if (op === "list") return json(await list(c.store, q.get("q") ?? ""))
    if (op === "me") {
      if (!session) return json({ active: false })
      try {
        await auth.access(c, session)
        return json({ active: true })
      } catch (e) {
        if (e instanceof Failure && e.status === 401) return json({ active: false })
        throw e
      }
    }
    if (op === "inspect" || op === "source" || op === "download") {
      const release = await inspect(c.store, q.get("ref") ?? "")
      if (op === "inspect") return json(release)
      if (op === "source") return json(await source(c.store, release))
      return new Response(new Uint8Array(await download(c.store, release)), {
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": 'attachment; filename="' + release.manifest.ref + '.zip"',
          "X-Grove-SHA256": release.sha256,
        },
      })
    }
  }
  if (req.method === "POST") {
    const origin = req.headers.get("origin")
    if (origin !== c.origin && !(op === "publish" && !origin))
      throw new Failure(403, "Origin denied.")
    const ip = local
      ? "local"
      : (req.headers.get("x-vercel-forwarded-for")?.split(",")[0] ?? "unknown")
    await auth.limit(c, "ip:" + ip, 60)
    const data = await body(req)
    switch (op) {
      case "publish": {
        const bearer = req.headers.get("authorization")?.match(/^Bearer grove_(.+)$/)?.[1] ?? ""
        const { id, scope } = await auth.access(c, bearer, true)
        await auth.limit(c, "publish:" + id, 12)
        return json(await publish(c.store, id, scope!, data), { status: 201 })
      }
      case "register":
      case "reset":
        return json(await auth.start(c, data))
      case "confirm":
        await auth.finish(c, data)
        return json({ ok: true })
      case "login":
        return cookie(await auth.login(c, data))
      case "token":
      case "logout":
      case "revoke": {
        const result = await auth.changeSession(c, session, op, data)
        return op === "logout" ? cookie("") : json(result)
      }
    }
  }
  throw new Failure(404, "Unknown operation.")
}

export async function handle(req: Request, c: auth.Config) {
  let response
  try {
    response = await route(req, c)
  } catch (error) {
    const failure =
      error instanceof Failure
        ? error
        : error instanceof ZodError
          ? new Failure(400, "Invalid input. Check the release format or form fields.")
          : new Failure(503, "Service unavailable. Please retry later.")
    response = Response.json({ error: failure.message }, { status: failure.status })
  }
  response.headers.set("Cache-Control", "private, no-store")
  response.headers.set("X-Content-Type-Options", "nosniff")
  return response
}
