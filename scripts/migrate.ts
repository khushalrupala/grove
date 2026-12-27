import { connect } from "../src/neon.ts"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"

async function migrate() {
  const sql = connect(process.env.DATABASE_URL || readFileSync(0, "utf8").trim())
  const [existing] = await sql`SELECT to_regclass('grove.documents') AS docs,
    to_regnamespace('grove') AS namespace`
  if (existing.namespace && !existing.docs) throw Error("Schema collision")
  if (!existing.namespace) {
    await sql.transaction([
      sql`CREATE SCHEMA grove`,
      sql`CREATE TABLE grove.documents (
        key text PRIMARY KEY, value jsonb NOT NULL, revision uuid NOT NULL
      )`,
      sql`REVOKE ALL ON SCHEMA grove FROM PUBLIC`,
      sql`REVOKE ALL ON TABLE grove.documents FROM PUBLIC`,
    ])
  }
  const key = "probe/" + randomUUID()
  const revision = randomUUID()
  const [, read, stale, removed] = await sql.transaction([
    sql`INSERT INTO grove.documents VALUES (${key},'{"probe":true}'::jsonb,${revision})`,
    sql`SELECT value FROM grove.documents WHERE key=${key} AND revision=${revision}`,
    sql`UPDATE grove.documents SET value='{}' WHERE key=${key} AND revision=${randomUUID()} RETURNING revision`,
    sql`DELETE FROM grove.documents WHERE key=${key} AND revision=${revision} RETURNING revision`,
  ])
  if (!read[0]?.value.probe || stale.length || removed.length !== 1) throw Error("Probe failed")
  console.log("Grove schema ready. Synthetic read, stale-write rejection and cleanup passed.")
}
migrate().catch(() => {
  console.error("Neon migration or probe failed. Check schema ownership and TLS.")
  process.exitCode = 1
})
