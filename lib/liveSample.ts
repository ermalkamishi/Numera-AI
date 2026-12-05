// When Numera is connected but the n8n invoice workflow is not yet, build the demo draft from the
// company's real customers and items, so "Approve" creates a valid draft in Numera.
import "server-only";
import { listCustomers, listItems } from "./numera";
import type { DraftInvoice } from "./types";

const iso = (offsetDays: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

export async function liveSampleDraft(source: DraftInvoice["source"], hint?: string): Promise<DraftInvoice> {
  const [customers, items] = await Promise.all([listCustomers(), listItems()]);
  const customer = customers.find((c) => c.status === "ACTIVE" && c.code) ?? customers.find((c) => c.status === "ACTIVE");
  const priced = items.filter((i) => i.status === "ACTIVE" && i.sellable && (i.prices.wholesale || i.prices.retail));
  if (!customer || priced.length === 0) throw new Error("No active customer or priced sellable item found in Numera.");

  const picks = priced.slice(0, source === "pdf" ? 3 : 2);
  return {
    customer: {
      id: customer.id,
      code: customer.code ?? "",
      name: customer.name,
      taxId: customer.taxNumber ?? undefined,
      city: customer.billingAddress?.city,
    },
    invoiceDate: iso(0),
    dueDate: iso(15),
    currency: "MKD",
    lines: picks.map((i, n) => ({
      itemCode: i.code ?? "",
      description: i.name,
      quantity: [10, 5, 20][n] ?? 1,
      unit: i.defaultSalesUnit,
      unitPrice: i.prices.wholesale || i.prices.retail || 0,
      vatRate: i.taxRate ?? 18,
    })),
    notes: hint ? `AI draft from: ${hint}` : "AI draft",
    confidence: source === "pdf" ? 0.93 : 0.86,
    source,
    warnings: [
      "Sample draft: the n8n workflow isn't connected yet, so these lines are real Numera items, not read from your input.",
    ],
  };
}
