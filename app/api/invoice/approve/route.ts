import { NumeraError, createDraftInvoice, isNumeraConfigured } from "@/lib/numera";
import type { ApiMeta, DraftInvoice } from "@/lib/types";

// Creates the approved draft invoice in Numera.
export async function POST(request: Request) {
  let draft: DraftInvoice;
  try {
    draft = (await request.json()) as DraftInvoice;
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const hasCustomer = Boolean(draft?.customer?.id || draft?.customer?.code);
  if (!hasCustomer || !Array.isArray(draft.lines) || draft.lines.length === 0) {
    return Response.json({ error: "Invoice needs a customer and at least one line." }, { status: 422 });
  }

  if (isNumeraConfigured()) {
    try {
      const created = await createDraftInvoice(draft);
      const note = created.repriced
        ? "Prices and VAT were set by Numera (customer agreement / price list / item price)."
        : undefined;
      return Response.json({ invoice: created, meta: { mode: "live", note } satisfies ApiMeta });
    } catch (err) {
      const status = err instanceof NumeraError ? 502 : 500;
      return Response.json({ error: err instanceof Error ? err.message : "Failed" }, { status });
    }
  }

  await new Promise((r) => setTimeout(r, 700));
  const number = `INV-DEMO-${String(Math.floor(Math.random() * 9000) + 1000)}`;
  return Response.json({
    invoice: { id: crypto.randomUUID(), number },
    meta: { mode: "mock", note: "Numera API not configured — nothing was saved." } satisfies ApiMeta,
  });
}
