import assert from "node:assert/strict"
import { palette } from "./palette.mjs"
assert.deepEqual(palette({color:"#000000",steps:3}),[
  "  --tint-1: #000000;", "  --tint-2: #808080;", "  --tint-3: #ffffff;"
])
assert.throws(() => palette({color:"hello"}))
