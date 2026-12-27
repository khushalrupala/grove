# @aixis/grove

Use Node.js 22+ to download editable source from [Grove](https://grove-ecru.vercel.app).

```sh
npx @aixis/grove get invoice
```

Or install once and work anywhere.

```sh
npm install -g @aixis/grove
grove list --json
grove inspect invoice@1.0.0 --json
grove get invoice@1.0.0 ./tools/invoice --json
```

A bare name selects the highest stable version. The default folder is the tool name. Use a new destination under a trusted directory. The CLI checks SHA-256, writes regular files and leaves execution to you. Review the code before using the runtime in grove.json. Invoice uses Python 3.10+. See the [agent guide](https://github.com/khushalrupala/grove/blob/main/docs/protocol.md#agents).
