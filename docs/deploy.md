# Deploy Grove

Local development needs only `npm ci && npm run dev`. The following is the single production path. Use a dedicated project and a reviewed checkout on main. Keep secret values out of source files, chat, shell history and build logs.

## Provision

1. Use a [Neon database](https://neon.com/docs/serverless/serverless-driver) with TLS. Run `npm ci`, then run the migration below using a trusted terminal. It creates only the `grove` schema and `grove.documents` when absent, then checks read, stale-update rejection and cleanup with a synthetic row. Use a separate runtime role limited to schema usage and SELECT, INSERT and UPDATE on this table where possible.
2. Create a **private** Cloudflare R2 Standard bucket. Leave public access off. Create an [S3 credential](https://developers.cloudflare.com/r2/api/tokens/) with Object Read & Write only for this bucket. Use the default jurisdiction endpoint. The registry uses [atomic conditional PUT](https://developers.cloudflare.com/r2/api/s3/api/) for ZIPs.
3. Verify a sender domain in Resend. Create a [sending-only key](https://resend.com/docs/dashboard/api-keys/introduction) scoped to that domain. The server uses the [email API](https://resend.com/docs/api-reference/emails/send-email) for verification and reset links.
4. Create a fresh Vercel project, select the Other preset and Node.js 22, then link this checkout. The repository supplies build settings, response headers and a [Node function](https://vercel.com/docs/functions/runtimes/node-js). Use the project's assigned production HTTPS domain. Avoid enabling automatic deployment from unreviewed branches.

```sh
python3 -I -c 'import getpass; print(getpass.getpass("Neon URL: "))' | node --import tsx scripts/migrate.ts
npx vercel link
git rev-parse HEAD
```

## Configure and deploy

In **Project Settings → Environment Variables**, select **Production only**. Use [Secret variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables) for every sensitive field. [The template](../.env.example) contains names and harmless examples only. Do not pull production secrets to local files.

| Key | Value |
| --- | --- |
| `DATABASE_URL` | Secret Neon URL with TLS, including `sslmode=require` or `verify-full` |
| `GROVE_SECRET` | Secret 32 random bytes represented as 64 lowercase hex characters. Keep stable across deployments because it keys account identifiers. |
| `R2_ACCOUNT_ID`, `R2_BUCKET` | Account ID and dedicated private bucket name |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Both S3 credential fields as secrets |
| `RESEND_API_KEY`, `RESEND_FROM` | Secret sending key and verified sender such as `Grove <grove@example.org>` |
| `GROVE_ORIGIN` | Canonical HTTPS origin without trailing slash |
| `GROVE_SEED_COMMIT` | Full reviewed Git SHA containing the bundled examples. If omitted, the Vercel Git commit SHA must be available. |

Generate the secret directly into the linked Vercel project if needed. Run once only.

```sh
openssl rand -hex 32 | tr -d '\n' | npx vercel env add GROVE_SECRET --environment production --sensitive
npm run build
npm test
npx vercel deploy --prod
```

Set the same non-secret `GROVE_ORIGIN` in your shell for the CLI. Run `python3 -I grove.py list`, inspect a release and clone it to a fresh directory. The first served request seeds only the three bundled examples. There is no remote administrative endpoint. The function returns 503 on missing configuration. Re-deploy after environment changes.

## Operations

Start small. The catalog uses one revision-checked JSONB document with a 400-release cap. Accounts and counters have separate keys. Failed concurrent publications can leave unreferenced archives. Back up both stores and the account secret. Monitor usage and set usage alerts before opening registration. [R2 free allowances](https://developers.cloudflare.com/r2/pricing/) are usage-based and do not cap spending. Review your hosting and mail plan limits. Provider credentials should never be available to pull requests.
