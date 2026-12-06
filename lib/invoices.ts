// Outbound invoices for the Invoicing page, from the Numera snapshot (npm run sync:numera),
// with a built-in example when no snapshot exists.
import "server-only";
import { loadSnapshot, type Doc } from "./stockAnalysis";

export type DocKind = "invoice" | "quotation" | "salesOrder" | "purchaseOrder";
export const DOC_KINDS: DocKind[] = ["invoice", "quotation", "salesOrder", "purchaseOrder"];
const SNAP_KEY = { invoice: "salesInvoices", quotation: "salesQuotations", salesOrder: "salesOrders", purchaseOrder: "purchaseOrders" } as const;

export interface InvoiceSummary {
  id: string;
  validUntil?: string;
  number: string;
  customer: string;
  date: string;
  dueDate: string;
  status: string;
  paymentStatus: string;
  currency: string;
  total: number;
  open: number;
  lineCount: number;
}

export interface InvoiceDetail extends InvoiceSummary {
  paymentTerm?: string;
  comment?: string | null;
  createdBy?: string;
  customerAddress?: string;
  customerTaxNumber?: string | null;
  lines: {
    code: string;
    name: string;
    description?: string | null;
    quantity: number;
    unit: string;
    unitPrice: number;
    discount: number;
    taxRate: number;
    amountExclTax: number;
    amountInclTax: number;
  }[];
  netTotal: number;
  taxes: { rate: number; amount: number }[];
}

export interface CompanyHeader {
  name: string;
  taxNumber?: string;
  address?: string;
  email?: string;
  phone?: string;
}

type FullDoc = Doc & {
  validUntil?: string | null;
  paymentTerm?: string;
  comment?: string | null;
  createdBy?: { name?: string };
  billingAddress?: { street?: string; city?: string; postalCode?: string; country?: string } | null;
  taxes?: { rate: number; baseTaxAmount: number }[];
};

const addr = (a?: { street?: string; city?: string; postalCode?: string; country?: string } | null) =>
  a ? [a.street, [a.postalCode, a.city].filter(Boolean).join(" "), a.country].filter(Boolean).join(", ") : undefined;

function summary(d: FullDoc): InvoiceSummary {
  return {
    id: d.id,
    number: d.number ?? "—",
    customer: (d.customer ?? d.supplier)?.name.trim() ?? "—",
    date: d.documentDate,
    dueDate: d.dueDate ?? d.requestedDeliveryDate ?? "",
    validUntil: d.validUntil ?? undefined,
    status: d.status ?? "",
    paymentStatus: d.paymentStatus ?? "",
    currency: d.currency ?? "MKD",
    total: d.totals?.amountInclTax ?? 0,
    open: d.totals?.openAmount ?? 0,
    lineCount: d.lines.length,
  };
}

function detail(d: FullDoc, customerTax?: string | null): InvoiceDetail {
  const rate = d.exchangeRate || 1;
  return {
    ...summary(d),
    paymentTerm: d.paymentTerm,
    comment: d.comment,
    createdBy: d.createdBy?.name,
    customerAddress: addr(d.billingAddress),
    customerTaxNumber: customerTax ?? d.customer?.code ?? null,
    lines: d.lines.map((l) => ({
      code: l.item?.code ?? "",
      name: l.item?.name ?? "—",
      description: l.description,
      quantity: l.quantity,
      unit: l.unit,
      unitPrice: l.unitPrice ?? 0,
      discount: l.discount ?? 0,
      taxRate: l.taxRate ?? 0,
      amountExclTax: l.amountExclTax,
      amountInclTax: l.amountInclTax ?? l.amountExclTax,
    })),
    netTotal: d.lines.reduce((s, l) => s + l.amountExclTax, 0),
    // taxes are reported in base currency; show them in the document currency
    taxes: (d.taxes ?? []).map((t) => ({ rate: t.rate, amount: t.baseTaxAmount / rate })),
  };
}

export async function getInvoicingData(kind: DocKind = "invoice") {
  const snap = await loadSnapshot();
  if (!snap || (kind !== "invoice" && !snap.docs[SNAP_KEY[kind] as keyof typeof snap.docs])) {
    if (kind !== "invoice") return { company: exampleCompany, invoices: [], defaultId: null, live: false };
    const ex = exampleInvoice();
    return { company: exampleCompany, invoices: [ex as InvoiceSummary], defaultId: ex.id, live: false };
  }
  const docs = Object.values(snap.docs[SNAP_KEY[kind] as keyof typeof snap.docs] ?? {}) as FullDoc[];
  docs.sort((a, b) => b.documentDate.localeCompare(a.documentDate) || (b.number ?? "").localeCompare(a.number ?? ""));
  const p = snap.companyProfile;
  const company: CompanyHeader = {
    name: p?.name ?? snap.company ?? "Company",
    taxNumber: p?.taxNumber ?? undefined,
    address: addr(p?.address),
    email: (p as { email?: string } | undefined)?.email,
    phone: (p as { phone?: string } | undefined)?.phone,
  };
  // A recent invoice with several lines makes the best example.
  const example = kind === "invoice" ? (docs.find((d) => d.lines.length >= 3) ?? docs[0]) : docs[0];
  return { company, invoices: docs.map(summary), defaultId: example?.id ?? null, live: true };
}

export async function getInvoice(id: string, kind: DocKind = "invoice"): Promise<InvoiceDetail | null> {
  const snap = await loadSnapshot();
  if (!snap) return id === EXAMPLE_ID ? exampleInvoice() : null;
  const d = snap.docs[SNAP_KEY[kind] as keyof typeof snap.docs]?.[id] as FullDoc | undefined;
  if (!d) return null;
  const cust = snap.customers?.find((c) => c.id === (d.customer ?? d.supplier)?.id);
  return detail(d, cust?.taxNumber);
}

// ---------- Built-in example (no Numera snapshot) ----------
const EXAMPLE_ID = "example-invoice";
const exampleCompany: CompanyHeader = {
  name: "Demo Client Ltd",
  taxNumber: "MK4080019581894",
  address: "Roosevelt, 101, 1000 Skopje, MK",
};

function exampleInvoice(): InvoiceDetail {
  const lines = [
    { code: "FR-100003", name: "Mango", quantity: 12, unit: "kg", unitPrice: 690, taxRate: 18 },
    { code: "FR-100002", name: "Kiwi", quantity: 20, unit: "kg", unitPrice: 780, taxRate: 18 },
    { code: "FR-100010", name: "Passion Fruit", quantity: 6, unit: "kg", unitPrice: 490, taxRate: 18 },
  ].map((l) => ({
    ...l,
    description: null,
    discount: 0,
    amountExclTax: l.quantity * l.unitPrice,
    amountInclTax: l.quantity * l.unitPrice * (1 + l.taxRate / 100),
  }));
  const net = lines.reduce((s, l) => s + l.amountExclTax, 0);
  return {
    id: EXAMPLE_ID,
    number: "40000123",
    customer: "Partner & Co",
    date: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10),
    status: "CONFIRMED",
    paymentStatus: "UNPAID",
    currency: "MKD",
    total: net * 1.18,
    open: net * 1.18,
    lineCount: lines.length,
    paymentTerm: "NET_15",
    customerAddress: "Skopje, MK",
    lines,
    netTotal: net,
    taxes: [{ rate: 18, amount: net * 0.18 }],
  };
}
