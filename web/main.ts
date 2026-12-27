import type { Release } from "../src/registry.ts"
import { icon, landscape } from "./art.ts"

const get = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
const dialog = get<HTMLDialogElement>("dialog")
const panel = get("#panel")
const notice = get("#notice")
const search = get<HTMLInputElement>(".search input")
const status = get("#status")
const repo = "https://github.com/khushalrupala/grove"
const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
const title = (name: string) => name.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase())
const endpoint = (op: string, ref = "") => "/api/grove?" + new URLSearchParams({ op, ref })
const errorText = (e: unknown) => (e instanceof Error ? e.message : "Network error. Try again.")
const cmd = (text: string) =>
  '<div class="code"><code>' + esc(text) + "</code><button data-copy>Copy</button></div>"
let releases: Release[] = []
let runtime = "All",
  active = false,
  confirmation = ""
let generation = 0

async function api<T>(op: string, body?: object, ref = ""): Promise<T> {
  const response = await fetch(
    endpoint(op, ref),
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  )
  const json = await response.json()
  if (!response.ok) throw Error(json.error ?? "Unable to complete request.")
  return json
}
function render() {
  const seen = new Set<string>()
  const query = search.value.trim().toLowerCase()
  const cards = []
  for (const { manifest: m } of releases) {
    const [name, v] = m.ref.split("@")
    if (seen.has(name) || ![m.ref, m.summary, m.runtime].join(" ").toLowerCase().includes(query))
      continue
    if (runtime !== "All" && !m.runtime.startsWith(runtime)) continue
    seen.add(name)
    cards.push(
      '<a class="card" href="#tool/' +
        name +
        "@" +
        v +
        '"><div class="top"><div class="tile ' +
        (["focus", "palette", "invoice"].includes(name) ? name : "") +
        '">' +
        icon(name) +
        '</div><span class="arrow" aria-hidden="true">↗</span></div><h3>' +
        title(name) +
        "</h3><p>" +
        esc(m.summary) +
        '</p><div class="meta">' +
        esc(m.runtime) +
        "<span>v" +
        v +
        "</span></div></a>",
    )
  }
  get("#grid").innerHTML = cards.join("")
  status.textContent = cards.length ? "" : "No matching tools. Try another search or runtime."
}
function filters() {
  get(".filters").innerHTML = ["All", "Python", "Node.js"]
    .map((name) => '<button aria-pressed="' + (name === runtime) + '">' + name + "</button>")
    .join("")
}
get(".filters").onclick = (e) => {
  const button = (e.target as HTMLElement).closest("button")
  if (!button) return
  runtime = button.textContent!
  filters()
  render()
  get<HTMLButtonElement>(".filters [aria-pressed=true]").focus()
}
get("#copy-install").onclick = async () => {
  const feedback = get("#feedback")
  const code = get(".install code")
  try {
    await navigator.clipboard.writeText(code.textContent!)
    feedback.textContent = "Copied"
  } catch {
    const range = document.createRange()
    range.selectNodeContents(code)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    feedback.textContent = "Copy selected text"
  }
  setTimeout(() => (feedback.textContent = ""), 2000)
}
search.oninput = render
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !dialog.open && document.activeElement !== search) {
    e.preventDefault()
    search.focus()
  }
})
function account() {
  get("#account").textContent = active ? "Account" : "Sign in"
}
function show(heading: string, html: string, wide = false) {
  notice.textContent = ""
  panel.innerHTML = '<h2 id="title">' + esc(heading) + "</h2>" + html
  dialog.classList.toggle("wide", wide)
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
function dismiss() {
  history.replaceState(null, "", location.pathname)
  confirmation = ""
  generation++
  dialog.close()
  panel.replaceChildren()
}
get(".close").onclick = dismiss
dialog.oncancel = (e) => {
  e.preventDefault()
  dismiss()
}
dialog.onclick = async (e) => {
  const btn = (e.target as HTMLElement).closest("button")
  if (!btn) return
  try {
    if (btn.hasAttribute("data-copy")) {
      const text =
        btn.parentElement!.querySelector("code")?.textContent ??
        get<HTMLInputElement>("#credential").value
      await navigator.clipboard.writeText(text)
      btn.textContent = "Copied"
      setTimeout(() => (btn.textContent = "Copy"), 1500)
    } else if (btn.dataset.action) {
      await api(btn.dataset.action, {})
      if (btn.dataset.action === "logout") {
        active = false
        account()
        dismiss()
      } else {
        publisher()
        notice.textContent = "Publishing token revoked."
      }
    }
  } catch (e) {
    notice.textContent = errorText(e)
  }
}
const client = location.origin === "https://grove-ecru.vercel.app"
  ? "npx @aixis/grove "
  : "GROVE_ORIGIN=" + location.origin + " npx @aixis/grove "

function guide() {
  show(
    "How it works",
    "<p>With Node.js 22+, download an editable tool from any folder.</p>" +
      cmd(client + "get invoice") +
      "<p>Install once for repeated use on the public marketplace.</p>" +
      cmd("npm install -g @aixis/grove") +
      cmd("grove list") +
      cmd("grove inspect invoice@1.0.0") +
      cmd("grove get invoice@1.0.0 ./tools/invoice") +
      "<p>Each copy includes source, settings, an example and tests. Review the files before running them. Invoice needs Python 3.10+ to run. Your edits stay local.</p>" +
      '<a href="' +
      repo +
      '/blob/main/docs/protocol.md">Read the API and agent guide ↗</a>',
  )
}

async function details(ref: string, view: number) {
  const release = releases.find((r) => r.manifest.ref === ref)
  if (!release) {
    show("Release unavailable", "<p>Return to the catalog and choose a published version.</p>")
    return
  }
  const m = release.manifest
  const name = ref.split("@")[0]
  const options = releases
    .filter((r) => r.manifest.ref.startsWith(name + "@"))
    .map(
      ({ manifest: { ref: r } }) =>
        '<option value="' +
        r +
        '" ' +
        (r === ref ? "selected" : "") +
        ">v" +
        r.split("@")[1] +
        "</option>",
    )
    .join("")
  const command = client + "get " + ref + " ./" + name + " --sha256 " + release.sha256
  show(
    title(name),
    "<p>" +
      esc(m.summary) +
      '</p><div class="row"><select aria-label="Version" id="version">' +
      options +
      "</select>" +
      "<small>" +
      esc(m.runtime) +
      " · MIT · " +
      (release.bytes / 1024).toFixed(1) +
      ' KiB</small><a class="btn" href="' +
      endpoint("download", ref) +
      '">Download ZIP ↓</a></div>' +
      cmd(command) +
      "<small>Use Node.js 22+ from any folder. Choose a new destination. Review the source before running it with " + esc(m.runtime) + ".</small>" +
      '<div class="top"><h3>Source</h3><select aria-label="Source file" id="file">' +
      [m.entrypoint, "grove.json", ...m.files.filter((f) => f !== m.entrypoint)]
        .map((f) => "<option>" + f + "</option>")
        .join("") +
      "</select></div>" +
      '<pre id="code" tabindex="0">Loading source…</pre><details><summary>Release details</summary><pre id="info"></pre></details>',
    true,
  )
  get("#info").textContent = JSON.stringify(release, null, 2)
  const select = get<HTMLSelectElement>("#version")
  select.onchange = () => (location.hash = "tool/" + select.value)
  const files = await api<Record<string, string>>("source", undefined, ref)
  if (view !== generation) return
  const file = get<HTMLSelectElement>("#file")
  const update = () => (get("#code").textContent = files[file.value])
  file.onchange = update
  update()
}

function publisher() {
  show(
    "Publish a tool",
    '<p>1. Start with a <a href="' +
      repo +
      '/tree/main/catalog/invoice/1.0.0">sample manifest</a>. Choose a unique name and commit the files in Git.</p>' +
      "<p>2. Review the exact files to publish. Replace ./my-tool with your app folder.</p>" +
      cmd('python3 -I grove.py publish ./my-tool --commit "$(git -C ./my-tool rev-parse HEAD)"') +
      (active
        ? '<form data-op="token"><label>Tool name, without version<input name="tool" required maxlength="48" placeholder="my-tool" pattern="[a-z][a-z0-9\\-]*"></label><button class="btn">Create 15-minute token</button></form>' +
          '<div id="issued"></div><div class="row"><button data-action="revoke" class="secondary">Revoke token</button><button data-action="logout" class="secondary">Sign out</button></div>'
        : '<a class="btn" href="#login">Sign in to publish</a>') +
      "<p>3. Set GROVE_TOKEN privately in your shell. Publishing makes the listed files public under MIT. Versions are permanent.</p>" +
      cmd(
        "GROVE_ORIGIN=" +
          location.origin +
          ' python3 -I grove.py publish ./my-tool --commit "$(git -C ./my-tool rev-parse HEAD)" --public',
      ) +
      '<a href="' +
      repo +
      '/blob/main/docs/protocol.md">Publishing guide ↗</a>',
  )
}
function form(mode: string) {
  const confirm = mode === "confirm"
  const login = mode === "login"
  const heading = confirm
    ? "Set your password"
    : login
      ? "Sign in"
      : mode === "reset"
        ? "Reset password"
        : "Create account"
  show(
    heading,
    "<p>" +
      (login
        ? "Sign in to publish. Exploring and cloning are open to everyone."
        : confirm
          ? "Choose a password of 12 to 128 characters."
          : "We’ll email you a link to verify your address and set a password.") +
      "</p>" +
      '<form data-op="' +
      mode +
      '">' +
      (confirm
        ? ""
        : '<label>Email<input required type="email" name="email" autocomplete="email"></label>') +
      (confirm || login
        ? '<label>Password<input required type="password" minlength="12" maxlength="128" name="password" autocomplete="' +
          (login ? "current-password" : "new-password") +
          '"></label>'
        : "") +
      '<button class="btn">' +
      (login ? "Sign in" : confirm ? "Save password" : "Send link") +
      "</button></form>" +
      (login
        ? '<div class="top"><a href="#register">Create account</a><a href="#reset">Forgot password?</a></div>'
        : '<a href="#login">Back to sign in</a>'),
  )
}

panel.onsubmit = async (e) => {
  e.preventDefault()
  const form = e.target as HTMLFormElement
  const op = form.dataset.op!
  const fields = Object.fromEntries(new FormData(form))
  if (op === "confirm") fields.token = confirmation
  const btn = form.querySelector("button")!
  btn.disabled = true
  const view = generation
  try {
    const result = await api<{ message?: string; token?: string }>(op, fields)
    if (view !== generation) return
    if (op === "login") {
      active = true
      account()
      location.hash = "publish"
    } else if (op === "confirm") {
      confirmation = ""
      location.hash = "login"
    } else if (op === "token") {
      get("#issued").innerHTML =
        '<label>GROVE_TOKEN · copy now<input id="credential" type="password" readonly autocomplete="off"></label><button class="secondary" data-copy>Copy</button>'
      get<HTMLInputElement>("#credential").value = result.token!
      notice.textContent = ""
    } else notice.textContent = result.message ?? "Done"
  } catch (e) {
    notice.textContent = errorText(e)
  } finally {
    btn.disabled = false
  }
}
async function route() {
  const view = ++generation
  const hash = location.hash.slice(1)
  try {
    if (hash.startsWith("tool/")) await details(hash.slice(5), view)
    else if (hash === "guide") guide()
    else if (hash === "publish" || (hash === "login" && active)) publisher()
    else if (["login", "register", "reset"].includes(hash)) form(hash)
    else if (confirmation) form("confirm")
    else dismiss()
  } catch (e) {
    if (view === generation) notice.textContent = errorText(e)
  }
}
async function init() {
  if (location.hash.startsWith("#confirm/")) {
    confirmation = location.hash.slice(9)
    history.replaceState(null, "", location.pathname)
  }
  get(".land").innerHTML = landscape()
  filters()
  try {
    releases = await api<Release[]>("list")
    render()
    active = (await api<{ active: boolean }>("me")).active
    account()
  } catch (e) {
    status.textContent = errorText(e)
  }
  window.onhashchange = route
  await route()
}
void init()
