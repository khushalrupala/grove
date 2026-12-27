import { build } from "esbuild"
import { cp, mkdir } from "node:fs/promises"
await mkdir("dist", { recursive: true })
await cp("public", "dist", { recursive: true })
await cp("AGENTS.md", "dist/llms.txt")
await build({
  entryPoints: ["web/main.ts"],
  outfile: "dist/app.js",
  bundle: true,
  minify: true,
  target: "es2022",
})
