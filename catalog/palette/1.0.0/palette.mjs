import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"

export function palette({ color, steps = 5 }) {
  if (!/^#[\da-f]{6}$/i.test(color) || !Number.isInteger(steps) || steps < 2 || steps > 20)
    throw new Error("Use #rrggbb and 2–20 steps")
  const channels = color.slice(1).match(/../g).map(value => parseInt(value, 16))
  return Array.from({ length: steps }, (_, index) => {
    const hex = channels.map(n => Math.round(n + (255 - n) * index / (steps - 1))
      .toString(16).padStart(2, "0")).join("")
    return "  --tint-" + (index + 1) + ": #" + hex + ";"
  })
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const input = JSON.parse(readFileSync(process.argv[2], "utf8"))
  console.log([":root {", ...palette(input), "}"].join("\n"))
}
