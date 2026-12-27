import { createHash } from "node:crypto"

export type ObjectValue = { bytes: Buffer; tag: string }
export interface Store {
  get(key: string): Promise<ObjectValue | undefined>
  // Omitted tag means create only. False means another writer won.
  put(key: string, bytes: Buffer, tag?: string): Promise<boolean>
}
export const digest = (data: Buffer | string) => createHash("sha256").update(data).digest("hex")

export class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function read<T>(store: Store, key: string): Promise<T | undefined> {
  const item = await store.get(key)
  if (item) return JSON.parse(item.bytes.toString())
}

export async function update<T>(store: Store, key: string, change: (current?: T) => T) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const current = await store.get(key)
    const next = change(current && JSON.parse(current.bytes.toString()))
    if (await store.put(key, Buffer.from(JSON.stringify(next)), current?.tag)) return next
  }
  throw new Failure(409, "Concurrent update. Try again.")
}
