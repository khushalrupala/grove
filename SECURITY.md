# Security

Please report security issues privately through [GitHub security advisories](https://github.com/khushalrupala/grove/security/advisories/new). Include the affected version and a minimal sanitized reproduction. Never post credentials, real verification links, private source or personal data in an issue.

## Trust boundaries

- All releases are public. Review each listed file, examples and defaults before publishing. Name restrictions and credential-pattern checks catch common mistakes only. Rotate any accidentally published secret immediately.
- Grove stores ZIPs in a private bucket and serves only indexed releases after a digest check. Registry writes are create-only at the package layer and revision-checked at the catalog layer. The infrastructure owner still controls the underlying stores.
- A package is untrusted input. The server displays source as text. Clients never install dependencies or run downloaded code during clone. Do not run unreviewed packages on machines with access to credentials. A plain ZIP download does not provide the CLI's additional checks.
- The CLI expects Git repositories and destination parents under your control. It rejects traversal, symlink paths, existing targets and unsafe ZIP members. Write failures can leave an incomplete new directory. Never put credentials in a registry URL.
- Accounts are keyed by HMAC of normalized email. Passwords use salted [scrypt](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) with N=131072, r=8, p=1. The database stores only digests of random grants. Email links expire after 20 minutes. Password changes invalidate sessions and CLI grants. Login replaces the previous session. Production cookies are Secure, HttpOnly and SameSite=Strict. Browser writes require an exact origin. Sessions last 12 hours and publishing tokens last 15 minutes.
- The app limits writes by IP, account and operation, and caps outstanding password work per instance. Public reads have no built-in traffic budget. Use provider controls for abuse and cost protection. Hosted malware scanning, moderation workflows and independent publisher attestations are outside v1.
- Use only the latest release. The development server and local mail file are for a trusted single-user workstation. Keep the server bound to loopback.
