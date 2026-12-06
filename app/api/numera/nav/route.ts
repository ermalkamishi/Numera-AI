import { connection } from "next/server";
import { loadSnapshot } from "@/lib/stockAnalysis";

// Record counts shown as badges in the sidebar (from the Numera snapshot; no secrets).
export async function GET() {
  await connection();
  const snap = await loadSnapshot();
  if (!snap) return Response.json({ company: null, counts: {} });
  const n = (k: keyof typeof snap.docs) => Object.keys(snap.docs[k] ?? {}).length;
  return Response.json({
    company: snap.companyProfile?.name ?? snap.company ?? null,
    counts: {
      quotations: Object.keys(snap.docs.salesQuotations ?? {}).length,
      salesOrders: Object.keys(snap.docs.salesOrders ?? {}).length,
      invoices: n("salesInvoices"),
      creditNotes: n("salesCreditNotes"),
      purchaseOrders: n("purchaseOrders"),
      goodsReceipts: n("goodsReceipts"),
      suppliers: snap.suppliers?.length ?? 0,
      customers: snap.customers?.length ?? 0,
      items: snap.items?.length ?? 0,
    },
  });
}
