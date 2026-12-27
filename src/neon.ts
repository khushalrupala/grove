import { neon } from "@neondatabase/serverless"
import { randomUUID } from "node:crypto"
import type { Store } from "./store.js"

export function connect(uri: string) {
  const url = new URL(uri)
  if (
    !url.hostname.endsWith(".neon.tech") ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["require", "verify-full"].includes(url.searchParams.get("sslmode") ?? "")
  )
    throw Error("Expected a TLS Neon URL")
  return neon(uri)
}

export function metadata(uri: string): Store {
  const sql = connect(uri)
  return {
    async get(key) {
      const [row] = await sql`SELECT value, revision FROM grove.documents WHERE key = ${key}`
      if (row) return { bytes: Buffer.from(JSON.stringify(row.value)), tag: row.revision as string }
    },
    async put(key, bytes, tag) {
      const value = bytes.toString()
      const revision = randomUUID()
      const result = tag
        ? await sql`UPDATE grove.documents SET value=${value}::jsonb, revision=${revision}
            WHERE key=${key} AND revision=${tag} RETURNING revision`
        : await sql`INSERT INTO grove.documents(key,value,revision) VALUES(${key},${value}::jsonb,${revision})
            ON CONFLICT (key) DO NOTHING RETURNING revision`
      return result.length === 1
    },
  }
}

export function storage(meta: Store, archives: Store): Store {
  const choose = (key: string) => (key.startsWith("packages/") ? archives : meta)
  return {
    get: (key) => choose(key).get(key),
    put: (key, bytes, tag) => choose(key).put(key, bytes, tag),
  }
}
