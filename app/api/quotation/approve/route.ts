import { NumeraError, createDraftQuotation, isNumeraConfigured } from "@/lib/numera";
import type { ApiMeta, DraftInvoice } from "@/lib/types";

// Creates the reviewed quotation in Numera as a draft (the first step towards an order and invoice).
export async function POST(request: Request) {
  let draft: DraftInvoice;
  try {
    draft = (await request.json()) as DraftInvoice;
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!(draft?.customer?.id || draft?.customer?.code) || !Array.isArray(draft.lines) || draft.lines.length === 0) {
    return Response.json({ error: "A quotation needs a customer and at least one product." }, { status: 422 });
  }

  if (isNumeraConfigured()) {
    try {
      const created = await createDraftQuotation(draft);
      const note = created.repriced ? "Prices and VAT were set by Numera (customer agreement / price list / item price)." : undefined;
      return Response.json({ quotation: created, meta: { mode: "live", note } satisfies ApiMeta });
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : "Failed" }, { status: err instanceof NumeraError ? 502 : 500 });
    }
  }

  await new Promise((r) => setTimeout(r, 700));
  return Response.json({
    quotation: { id: crypto.randomUUID(), number: `QUO-DEMO-${Math.floor(Math.random() * 9000) + 1000}` },
    meta: { mode: "mock", note: "Numera API not configured — nothing was saved." } satisfies ApiMeta,
  });
}
