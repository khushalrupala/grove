# Invoice Studio · Agent guide

Use this tool to create a private editable invoice draft. The CLI reads JSON and emits totals to stdout. The generated HTML opens offline in a browser. Only send or publish a completed document after user approval. Never include private invoice data in a release.

## First run

Review the source and run these commands in the downloaded folder with Node 22+. Use new output paths.

```sh
node test.mjs
node studio.mjs list
node studio.mjs example.json draft.html
node studio.mjs example gst > gst-sample.json
node studio.mjs gst-sample.json ledger.html --print
```

Open draft.html to change items, dates, parties, payment instructions or layout. Sample loading replaces current edits after confirmation. Save JSON to keep edits. Restore with `node studio.mjs invoice.json edited.html`. Print on A4 with background graphics enabled and browser headers off. The print-only file still needs JavaScript. Share the exported PDF with the recipient.

For local typography, review the optional Fontsource packages in package-lock.json and run `npm ci --ignore-scripts --no-audit` once. Add `--fonts` to embed Manrope, Newsreader, IBM Plex Mono and Noto Sans Gujarati with license notices. Standard system fallbacks work without installation. No external requests occur during preview or print.

## Agent contract

Use `node studio.mjs - new.html --print` with one JSON document on stdin. Omit the output path to calculate only. A failed check exits nonzero. Import calculate(data) and documentHTML(data,{editor:false,fonts:true}) from studio.mjs in a Node host. Check article.dataset.balance against the integer balance before printing. Wait for document.fonts.ready. Export locally with Chromium page.pdf using preferCSSPageSize and printBackground. Never execute scripts supplied in customer fields.

Start from example.json or examples.json. Ask for missing parties, dates, currency, items, tax treatment and payment details. Keep sample content out of real documents. Set kind to service, goods, retainer or gst. A retainer describes a period in reference and creates one document per run. Use template atelier for editorial services, carbon for a dark statement, pearl for a light monochrome layout, signal for a sales summary or ledger for a ruled trade invoice. Every type accepts all five templates.

Required fields are number, issue and due (YYYY-MM-DD), seller, client, kind, template, currency, tax and items. USD, GBP, EUR and INR use two decimal places. Each item takes label, qty (up to three decimal places), optional unit, rate in minor units and bps in basis points. For example 7800 is ₹78.00 and 500 means 5%. Use tax none or single for ordinary invoices. Totals include an optional discount before tax, delivery after tax and paid amount. All three are integer minor units. No automatic currency conversion. Keep monetary values unchanged when switching templates.

GST drafts require INR, sellerId, address, billing, supply and each item's code (HSN/SAC). Verify buyerId, transport and terms with the user. Choose split for CGST plus SGST or integrated for IGST according to the transaction. Use the full rate in bps. Each component rounds half up per line. The sample yields ₹2,88,990.00 taxable and ₹3,03,439.50 total. Confirm tax rates, required particulars and local filing or signing obligations with the issuer. This tool creates drafts only.

## Customise

Keep a local fork. Modify styles.css for spacing, type and print rules. Add a named layout to engine.js templates, editor.js styles and styles.css. Change examples separately. Keep monetary logic in engine.js. Run node test.mjs, verify the example balance of USD 3,000.00 and inspect print previews with short and long data before adopting changes. Preserve licenses. Store the chosen version, archive hash, edits and test command in project instructions.
