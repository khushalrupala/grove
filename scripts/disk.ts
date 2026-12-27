import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { dirname, join } from "node:path"
import { digest, type Store } from "../src/store.ts"

// Single dev process. No await between comparing and atomically replacing.
export function disk(root: string): Store {
  function load(path: string) {
    try {
      const bytes = readFileSync(path)
      return { bytes, tag: digest(bytes) }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e
    }
  }
  return {
    async get(key) {
      return load(join(root, key))
    },
    async put(key, data, tag) {
      const path = join(root, key)
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
      if (load(path)?.tag !== tag) return false
      const temp = path + "." + randomUUID()
      writeFileSync(temp, data, { flag: "wx", mode: 0o600 })
      renameSync(temp, path)
      return true
    },
  }
}
