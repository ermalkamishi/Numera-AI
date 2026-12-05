// Home dashboard figures, computed from the Numera snapshot (npm run sync:numera).
import "server-only";
import { loadSnapshot, type Doc } from "./stockAnalysis";

export interface Dashboard {
  company: { name: string; shortName: string; taxNumber?: string; city?: string; currency: string };
  syncedAt?: string;
  kpis: {
    revenue12m: number;
    revenuePrev12m: number;
    invoices12m: number;
    openReceivables: number;
    overdueAmount: number;
    overdueCount: number;
    activeCustomers: number;
    customersTotal: number;
    sellableItems: number;
  };
  monthly: { month: string; label: string; current: number; previous: number }[];
  recentInvoices: {
    id: string;
    number: string;
    customer: string;
    date: string;
    dueDate: string;
    status: string;
    paymentStatus: string;
    total: number;
    currency: string;
    open: number;
  }[];
  topCustomers: { name: string; revenue: number; invoices: number; open: number }[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ym = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

export async function getDashboard(): Promise<Dashboard | null> {
  const snap = await loadSnapshot();
  if (!snap) return null;

  const invoices = Object.values(snap.docs.salesInvoices ?? {});
  const credits = Object.values(snap.docs.salesCreditNotes ?? {});
  const net = (d: Doc) => d.totals?.baseAmountExclTax ?? 0;

  // 12 calendar months ending with the current month, and the 12 before them.
  const now = new Date();
  const months: string[] = [];
  for (let i = 11; i >= 0; i--) months.push(ym(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))));
  const prevMonth = (m: string) => `${Number(m.slice(0, 4)) - 1}${m.slice(4)}`;
  const byMonth = new Map<string, number>();
  for (const d of invoices) byMonth.set(d.documentDate.slice(0, 7), (byMonth.get(d.documentDate.slice(0, 7)) ?? 0) + net(d));
  for (const d of credits) byMonth.set(d.documentDate.slice(0, 7), (byMonth.get(d.documentDate.slice(0, 7)) ?? 0) - net(d));

  const monthly = months.map((m) => ({
    month: m,
    label: `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`,
    current: Math.round(byMonth.get(m) ?? 0),
    previous: Math.round(byMonth.get(prevMonth(m)) ?? 0),
  }));

  const first = months[0];
  const in12 = invoices.filter((d) => d.documentDate.slice(0, 7) >= first);
  const open = (d: Doc) => {
    const o = d.totals?.openAmount ?? 0;
    // openAmount is in the document currency; convert to base currency
    return o * (d.exchangeRate || 1);
  };
  const overdue = invoices.filter((d) => d.status === "OVERDUE" && open(d) > 0);

  const customerStats = new Map<string, { name: string; revenue: number; invoices: number; open: number }>();
  for (const d of in12) {
    if (!d.customer) continue;
    const c = customerStats.get(d.customer.id) ?? { name: d.customer.name.trim(), revenue: 0, invoices: 0, open: 0 };
    c.revenue += net(d);
    c.invoices += 1;
    customerStats.set(d.customer.id, c);
  }
  for (const d of invoices) {
    const c = d.customer && customerStats.get(d.customer.id);
    if (c) c.open += open(d);
  }

  const profile = snap.companyProfile;
  const customers = snap.customers ?? [];
  return {
    company: {
      name: profile?.name ?? snap.company ?? "Numera company",
      shortName: profile?.shortName || profile?.name || snap.company || "Company",
      taxNumber: profile?.taxNumber ?? undefined,
      city: profile?.address?.city,
      currency: profile?.baseCurrency ?? "MKD",
    },
    syncedAt: snap.syncedAt,
    kpis: {
      revenue12m: monthly.reduce((s, m) => s + m.current, 0),
      revenuePrev12m: monthly.reduce((s, m) => s + m.previous, 0),
      invoices12m: in12.length,
      openReceivables: invoices.reduce((s, d) => s + open(d), 0),
      overdueAmount: overdue.reduce((s, d) => s + open(d), 0),
      overdueCount: overdue.length,
      activeCustomers: customerStats.size,
      customersTotal: customers.filter((c) => c.status === "ACTIVE").length,
      sellableItems: snap.items.filter((i) => i.sellable && i.status === "ACTIVE").length,
    },
    monthly,
    recentInvoices: [...invoices]
      .sort((a, b) => b.documentDate.localeCompare(a.documentDate) || (b.number ?? "").localeCompare(a.number ?? ""))
      .slice(0, 8)
      .map((d) => ({
        id: d.id,
        number: d.number ?? "—",
        customer: d.customer?.name.trim() ?? "—",
        date: d.documentDate,
        dueDate: d.dueDate ?? "",
        status: d.status ?? "",
        paymentStatus: d.paymentStatus ?? "",
        total: d.totals?.amountInclTax ?? 0,
        currency: d.currency ?? "MKD",
        open: d.totals?.openAmount ?? 0,
      })),
    topCustomers: [...customerStats.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 6),
  };
}

/** Master data for the invoice editor's pickers. */
export async function getMasterData() {
  const snap = await loadSnapshot();
  if (!snap) return null;
  return {
    customers: (snap.customers ?? [])
      .filter((c) => c.status === "ACTIVE")
      .map((c) => ({ id: c.id, code: c.code ?? "", name: c.name.trim(), city: c.billingAddress?.city, taxId: c.taxNumber ?? undefined }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    items: snap.items
      .filter((i) => i.status === "ACTIVE" && i.sellable && i.code)
      .map((i) => ({
        code: i.code!,
        name: i.name,
        unit: i.defaultSalesUnit || i.baseUnit,
        price: i.prices.wholesale || i.prices.retail || 0,
        vatRate: i.taxRate ?? 18,
      }))
      // priced items first (they make sensible invoice lines), then alphabetically
      .sort((a, b) => Number(b.price > 0) - Number(a.price > 0) || a.name.localeCompare(b.name)),
  };
}

export async function getCompanyName() {
  const snap = await loadSnapshot();
  const p = snap?.companyProfile;
  return p?.shortName || p?.name || snap?.company || null;
}
