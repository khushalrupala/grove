import { readFile } from "node:fs/promises"
import { list, publish } from "./registry.js"
import { Failure, type Store } from "./store.js"

export const curated = ["invoice", "invoice-studio", "focus", "palette"]

// Only the reviewed files shipped with this deployment can be seeded.
export async function seed(store: Store, commit: string) {
  const existing = await list(store)
  for (const name of curated) {
    if (existing.some((r) => r.manifest.ref === name + "@1.0.0")) continue
    const folder = "catalog/" + name + "/1.0.0/"
    const text = await readFile(folder + "grove.json", "utf8")
    const files: Record<string, string> = { "grove.json": text }
    for (const file of JSON.parse(text).files) files[file] = await readFile(folder + file, "utf8")
    try {
      await publish(store, "curated", name, { commit, files })
    } catch (e) {
      if (
        !(
          e instanceof Failure &&
          e.status === 409 &&
          (await list(store)).some((r) => r.manifest.ref === name + "@1.0.0")
        )
      )
        throw e
    }
  }
}
