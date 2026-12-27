# Contributing

Use Node.js 22, Python 3.10+ and Git on macOS or Linux. Run `npm ci`, then `npm run dev`. The local registry lives in `.grove/`. No production account, database or mail provider is needed.

Keep each change focused. Run `npm run build` for strict type checking and the browser bundle, then `npm test` for registry and end-to-end checks. The tests create disposable local Git histories, synthetic users and loopback servers. For UI changes check keyboard navigation and narrow screens.

When changing the release format, update [the protocol](docs/protocol.md), the server validator and CLI checks together. Add a failing case first. Keep installation data-only. Use fictional inputs and include tests for examples. Never commit local registry data or secrets.

For a security issue, follow [the private reporting instructions](SECURITY.md). Contributions are accepted under [MIT](LICENSE).
