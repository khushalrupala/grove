import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto"
import { z } from "zod"
import { digest, Failure, read, update, type Store } from "./store.js"
import { tool } from "./registry.js"

export type Config = {
  store: Store
  origin: string
  secret: string
  mail: (address: string, link: string, reset: boolean) => Promise<void>
}
type Grant = { hash: string; until: number }
type Account = {
  challenge?: Grant
  password?: string
  session?: Grant
  cli?: Grant & { tool: string }
}
const minute = 60_000
const random = () => randomBytes(32).toString("hex")
const grant = (token: string, minutes: number) => ({
  hash: digest(token),
  until: Date.now() + minutes * minute,
})
const denied = () => new Failure(401, "Invalid or expired credentials.")
const account = (id: string) => "private/users/" + id
const email = z.email().max(254).toLowerCase()
const password = z.string().min(12).max(128)
const valid = (token: string, g?: Grant) => g && g.until > Date.now() && digest(token) === g.hash

let hashing = 0
function derive(password: string, salt: string) {
  if (hashing >= 3) throw new Failure(429, "Please retry in a moment.")
  hashing++
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 ** 2 }, (err, data) =>
      err ? reject(err) : resolve(data),
    ),
  ).finally(() => {
    hashing--
  })
}
const opaque = (c: Config, value: string) =>
  createHmac("sha256", c.secret).update(value).digest("hex")

export async function limit(c: Config, key: string, max: number, minutes = 15) {
  const now = Date.now()
  await update<{ end: number; n: number }>(
    c.store,
    "private/limits/" + opaque(c, key),
    (current) => {
      if (!current || current.end <= now) return { end: now + minutes * minute, n: 1 }
      if (current.n >= max) throw new Failure(429, "Too many attempts. Please try again later.")
      return { ...current, n: current.n + 1 }
    },
  )
}

export async function start(c: Config, body: unknown) {
  const address = email.parse(z.object({ email: z.string() }).parse(body).email.trim())
  const id = opaque(c, "account:" + address)
  await limit(c, "mail:" + id, 3)
  await limit(c, "mail:global", 8)
  await limit(c, "mail:daily", 70, 1440)
  const token = id + "." + random()
  const user = await update<Account>(c.store, account(id), (current) => ({
    ...current,
    challenge: grant(token, 20),
  }))
  // Account existence never changes the response. Verification precedes password choice.
  await c.mail(address, c.origin + "/#confirm/" + token, Boolean(user.password))
  return { message: "Check your email for a link to set your password." }
}

function identity(token: string) {
  if (!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token)) throw denied()
  return token.split(".")[0]
}

export async function finish(c: Config, body: unknown) {
  const data = z.object({ token: z.string(), password }).parse(body)
  const key = account(identity(data.token))
  if (!valid(data.token, (await read<Account>(c.store, key))?.challenge)) throw denied()
  const salt = random()
  const hash = salt + ":" + (await derive(data.password, salt)).toString("hex")
  await update<Account>(c.store, key, (user) => {
    if (!valid(data.token, user?.challenge)) throw denied()
    return { password: hash }
  })
}

export async function login(c: Config, body: unknown) {
  const data = z.object({ email, password: z.string().max(128) }).parse(body)
  const id = opaque(c, "account:" + data.email)
  await limit(c, "login:" + id, 8)
  const user = await read<Account>(c.store, account(id))
  const [salt, hash] = user?.password?.split(":") ?? [random(), "0".repeat(128)]
  const computed = await derive(data.password, salt)
  if (!timingSafeEqual(computed, Buffer.from(hash, "hex")) || !user?.password) throw denied()
  const token = id + "." + random()
  await update<Account>(c.store, account(id), (current) => {
    if (!current || current.password !== user.password) throw denied()
    return { ...current, session: grant(token, 720), cli: undefined }
  })
  return token
}

export async function access(c: Config, token: string, cli = false) {
  const id = identity(token)
  const user = await read<Account>(c.store, account(id))
  if (!valid(token, cli ? user?.cli : user?.session)) throw denied()
  return { id, scope: user?.cli?.tool }
}

export async function changeSession(
  c: Config,
  token: string,
  action: "logout" | "revoke" | "token",
  body: unknown,
) {
  const id = identity(token)
  const credential = id + "." + random()
  const name = action === "token" ? z.object({ tool }).parse(body).tool : undefined
  await update<Account>(c.store, account(id), (user) => {
    if (!user || !valid(token, user.session)) throw denied()
    return {
      ...user,
      session: action === "logout" ? undefined : user.session,
      cli: name ? { ...grant(credential, 15), tool: name } : undefined,
    }
  })
  return name ? { token: "grove_" + credential, tool: name } : { ok: true }
}
