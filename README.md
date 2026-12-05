# Numera AI Automations — Demo

Demo website for two AI automations on top of [Numera](https://numera.mk):

The automations run inside the normal Numera pages, started by what the user does there:

- **Quotation automation** — **Sales → Quotations** (`/sales/quotations`): a PDF, an Excel/CSV sheet, a pasted
  email or a voice recording becomes a quotation draft; "Continue to invoice" carries it to Invoicing.

- **Invoice automation** — starts when the user drops a PDF anywhere on the page, dictates or types an
  invoice; the AI returns a draft to check and approve; approval creates a draft invoice in Numera.
- **Stock & supplier check** — runs by itself right after an invoice is created: how long the invoiced
  items last, what to reorder and the best supplier by price, delivery and reliability.

The Invoicing page lists the company's real invoices (from the Numera snapshot) and opens one as an example.

The AI logic runs in **n8n**; this app is the UI plus a thin backend (Next.js Route Handlers in
`app/api`) that keeps the Numera token on the server.

## Setup

```bash
npm install
cp .env.example .env.local   # then fill in the values — never commit .env.local
npm run dev
```

| variable                  | purpose                                             |
| ------------------------- | --------------------------------------------------- |
| `NUMERA_API_URL`          | Numera API base URL                                 |
| `NUMERA_API_TOKEN`        | Numera bearer token (server-side only)              |
| `N8N_INVOICE_WEBHOOK_URL` | n8n webhook for invoice extraction                  |
| `N8N_STOCK_WEBHOOK_URL`   | n8n webhook for stock & supplier recommendations    |
| `N8N_WEBHOOK_SECRET`      | optional, sent as `X-Webhook-Secret`                |

### Numera data for the stock page

```bash
npm run sync:numera
```

Downloads sales invoices, credit notes, goods receipts and purchase orders into
`.data/numera-snapshot.json` (gitignored). Numera returns document lines one document at a time and
allows 60 requests/minute, so the first run takes a few minutes; re-runs only fetch changed documents.
Run it again whenever you want fresh numbers.

Because the API has no stock levels, **stock is estimated** as goods received − sold + returns.
Supplier scores: price (unit price vs the cheapest supplier of the same item), delivery (purchase order →
goods receipt lead time) and reliability (on-time against the requested date, and received vs ordered).

### Prices on invoices

The API key has no `price-override` scope, so prices and VAT always come from Numera. AI drafts are
aligned to Numera's item prices before you review them, the price/VAT fields are locked, and Numera
prices the lines itself when the draft is created.

### Fallbacks

Any variable left empty falls back to built-in demo data, so the site always works. The pages show a
**Demo data** / **Live data** badge. `GET /api/status` reports what is configured (no secrets).

The request/response shapes n8n must follow are in [docs/n8n-contract.md](docs/n8n-contract.md).

## Structure

- `app/api/invoice/extract` — forwards PDF/audio/text to n8n, returns a `DraftInvoice`
- `app/api/invoice/approve` — creates the draft invoice in Numera
- `app/api/stock/recommendations?period=last_month|3m|12m` — n8n workflow → Numera snapshot → demo data
- `lib/stockAnalysis.ts` — stock estimate, top sellers, restock and supplier scoring
- `scripts/sync-numera.mjs` — Numera snapshot sync (rate-limited, incremental)
- `lib/numera.ts` — Numera API client (endpoint paths in `NUMERA_ENDPOINTS` to be mapped from the API docs)
- `lib/types.ts` — shared data contracts · `lib/mock.ts` — demo data
