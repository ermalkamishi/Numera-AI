import { DOC_KINDS, getInvoice, type DocKind } from "@/lib/invoices";

// One outbound invoice with its lines (from the Numera snapshot).
// `?kind=quotation|salesOrder|purchaseOrder` reads that document type instead.
export async function GET(req: Request, ctx: RouteContext<"/api/numera/invoices/[id]">) {
  const { id } = await ctx.params;
  const param = new URL(req.url).searchParams.get("kind") as DocKind | null;
  const kind = param && DOC_KINDS.includes(param) ? param : "invoice";
  const invoice = await getInvoice(id, kind);
  if (!invoice) return Response.json({ error: "Document not found" }, { status: 404 });
  return Response.json(invoice);
}
