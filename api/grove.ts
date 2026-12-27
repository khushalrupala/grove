import { metadata, storage } from "../src/neon.js"
import { seed } from "../src/examples.js"
import { handle } from "../src/http.js"
import { r2 } from "../src/r2.js"
import type { Config } from "../src/auth.js"

function configure(): Config {
  function need(key: string) {
    const value = process.env[key]?.trim()
    if (!value) throw Error("Missing configuration")
    return value
  }
  const origin = need("GROVE_ORIGIN")
  const secret = need("GROVE_SECRET")
  const apiKey = need("RESEND_API_KEY")
  const from = need("RESEND_FROM")
  if (
    new URL(origin).origin !== origin ||
    !origin.startsWith("https://") ||
    !/^[a-f0-9]{64}$/.test(secret)
  )
    throw Error("Invalid configuration")
  const archives = r2(
    need("R2_ACCOUNT_ID"),
    need("R2_BUCKET"),
    need("R2_ACCESS_KEY_ID"),
    need("R2_SECRET_ACCESS_KEY"),
  )
  const store = storage(metadata(need("DATABASE_URL")), archives)
  return {
    origin,
    secret,
    store,
    async mail(to, link, reset) {
      const subject = reset ? "Reset your Grove password" : "Verify your Grove email"
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          text:
            subject +
            " within 20 minutes:\n" +
            link +
            "\n\nIgnore this email if you didn't request it.",
        }),
        signal: AbortSignal.timeout(8000),
      })
      if (!response.ok) throw Error("Mail unavailable")
    },
  }
}

let config: Config | undefined
let ready: Promise<void> | undefined
export default {
  async fetch(request: Request) {
    try {
      config ??= configure()
      const commit = process.env.GROVE_SEED_COMMIT ?? process.env.VERCEL_GIT_COMMIT_SHA
      if (!commit || !/^[a-f0-9]{40}$/.test(commit)) throw Error("Missing seed provenance")
      ready ??= seed(config.store, commit)
      await ready
    } catch {
      ready = undefined
      return Response.json(
        { error: "Registry not configured." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      )
    }
    return handle(request, config)
  },
}
