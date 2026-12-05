import { getInvoice } from "@/lib/invoices";

// One outbound invoice with its lines (from the Numera snapshot).
// `?kind=quotation` reads a quotation instead.
export async function GET(req: Request, ctx: RouteContext<"/api/numera/invoices/[id]">) {
  const { id } = await ctx.params;
  const kind = new URL(req.url).searchParams.get("kind") === "quotation" ? "quotation" : "invoice";
  const invoice = await getInvoice(id, kind);
  if (!invoice) return Response.json({ error: "Invoice not found" }, { status: 404 });
  return Response.json(invoice);
}
