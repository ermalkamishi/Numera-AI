# n8n ↔ Website contract

The website never talks to n8n from the browser. The Next.js server (`app/api/*`) calls your n8n
**Webhook** nodes using the URLs in `.env.local`. If `N8N_WEBHOOK_SECRET` is set, every call carries
the header `X-Webhook-Secret: <value>` — check it in n8n (Webhook node → Header Auth).

TypeScript source of truth: [`lib/types.ts`](../lib/types.ts).

## 1. Invoice extraction — `N8N_INVOICE_WEBHOOK_URL`

**Request** `POST multipart/form-data`

| field    | when                 | content                                        |
| -------- | -------------------- | ---------------------------------------------- |
| `source` | always               | `pdf` \| `voice` \| `text`                     |
| `file`   | source = pdf         | the PDF (binary)                               |
| `audio`  | source = voice       | audio recording (webm/ogg)                     |
| `text`   | text, or voice       | typed text, or the browser's live transcript   |

**Response** `200 application/json` — a `DraftInvoice` (use "Respond to Webhook" node):

```json
{
  "customer": { "id": "5ffa4146-…", "code": "COM-015", "name": "ТРИГЛАВ ОСИГУРУВАЊЕ АД Скопје", "city": "Скопје" },
  "invoiceDate": "2026-12-05",
  "dueDate": "2026-12-20",
  "currency": "MKD",
  "lines": [
    { "itemCode": "FR-100003", "description": "Mango", "quantity": 10, "unit": "kg", "unitPrice": 690, "vatRate": 18 }
  ],
  "notes": "optional",
  "confidence": 0.9,
  "source": "pdf",
  "warnings": ["Due date not found — defaulted to 15 days."]
}
```

`customer.id` (preferred; some customers have no code) and `lines[].itemCode` must be **matched against
Numera master data** inside the workflow (`GET /customers`, `GET /items`, max `limit=100`) so approval can
create the invoice. `unit` must be one of the item's units.

**Prices / VAT:** the current API key has no `price-override` scope, so Numera refuses a price or VAT rate
that differs from its own. The website then retries without them and Numera prices the lines itself.
Best practice: take `unitPrice` / `vatRate` from the item in Numera (`prices.wholesale`, `taxRate`).

Numera API spec: [`numera-openapi.json`](numera-openapi.json). Rate limit: 60 requests/minute.

Approval is done by the website (`POST /api/invoice/approve` → Numera), not by n8n.

## 2. Quotations, Inbound Orders, Outbound Orders — FlowOps (`FLOWOPS_BASE_URL`)

These three pages use the **FlowOps** workflows. Their contract is
[`flowops-contract.pdf`](flowops-contract.pdf) (Dec 5, 2026); the TypeScript shapes are in
[`lib/flowops/types.ts`](../lib/flowops/types.ts).

| page                                   | `docType`        | Numera draft          |
| -------------------------------------- | ---------------- | --------------------- |
| Sales → Quotations                     | `quotation`      | sales quotation       |
| Sales → Inbound Orders                 | `sales_order`    | sales order           |
| Purchasing → Outbound Orders           | `purchase_order` | purchase order        |

The browser calls `/api/flowops/<route>`; the server forwards it to `$FLOWOPS_BASE_URL/flowops/<route>` and passes
the status code and JSON back unchanged (`app/api/flowops/[...path]/route.ts`). Routes: `intake`, `emails/fill`
(120 s timeout), `submit`, `forms`, `forms/dismiss`, `emails`, `lookups`. If `FLOWOPS_API_KEY` is set it is sent in
the header named by `FLOWOPS_API_KEY_HEADER` (default `X-API-Key`).

Here, unlike the invoice flow, n8n creates the Numera draft (`submit`). Without `FLOWOPS_BASE_URL`, a local demo
(`lib/flowops/mock.ts`) answers in the same shapes from the Numera snapshot and never contacts Numera.

## 3. Stock & supplier recommendations — `N8N_STOCK_WEBHOOK_URL`

**Request** `POST application/json`: `{ "period": "last_month" | "3m" | "12m" }`

Until this webhook is set, the website computes the same response itself from the Numera snapshot
(`lib/stockAnalysis.ts`) — a good reference for the n8n logic.

**Response** `200 application/json` — a `StockRecommendations`:

```json
{
  "period": { "from": "2026-11-01", "to": "2026-11-30" },
  "summary": "Short AI explanation for the user",
  "topSellers": [
    { "itemCode": "Item-MAT-4", "name": "Ajvar BOM", "unit": "kg", "quantitySold": 612, "revenue": 244800, "changePct": 18.4 }
  ],
  "restock": [
    { "itemCode": "Item-MAT-4", "name": "Ajvar BOM", "unit": "kg", "inStock": 82, "avgDailySales": 19.7,
      "daysOfCover": 4.2, "suggestedQty": 180, "priority": "high", "bestSupplierCode": "SUP-001" }
  ],
  "suppliers": [
    { "code": "SUP-001", "name": "Agro Pelagonija DOO", "city": "Prilep", "priceScore": 91, "deliveryScore": 84,
      "reliabilityScore": 96, "overallScore": 91, "avgLeadTimeDays": 3, "onTimeRate": 0.96,
      "itemsSupplied": ["Item-MAT-4"] }
  ]
}
```

Scores are 0–100 (higher is better). `avgLeadTimeDays` / `onTimeRate` may be `null` when there is no
purchase-order history for the supplier. `priority` is `high` | `medium` | `low`.
`restock[].bestSupplierCode` must match one of `suppliers[].code`.
