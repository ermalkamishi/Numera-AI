// Computes stock & supplier recommendations from the Numera snapshot
// (.data/numera-snapshot.json, written by `npm run sync:numera`).
//
// The API has no stock levels, so stock is ESTIMATED as:
//   confirmed goods receipts − invoiced sales + sales credit notes (returns)
// Opening balances and manual stock adjustments are not visible through the API.
import "server-only";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { PriceComparison, RestockSuggestion, StockPeriod, StockRecommendations, SupplierScore, TopSeller } from "./types";
import { fmtNum } from "./format";

const SNAPSHOT = path.join(process.cwd(), ".data", "numera-snapshot.json");

interface Line {
  item: { id: string; code: string | null; name: string } | null;
  quantity: number;
  unit: string;
  amountExclTax: number;
  description?: string | null;
  unitPrice?: number;
  discount?: number;
  taxRate?: number;
  amountInclTax?: number;
}
export interface Doc {
  id: string;
  number?: string | null;
  status?: string;
  paymentStatus?: string;
  currency?: string;
  customer?: { id: string; code: string | null; name: string };
  totals?: { amountInclTax: number; baseAmountExclTax: number; baseAmountInclTax: number; openAmount: number | null };
  documentDate: string;
  requestedDeliveryDate?: string | null;
  dueDate?: string | null;
  exchangeRate?: number | null;
  supplier?: { id: string; code: string | null; name: string };
  links?: { deliveryIds?: string[] };
  lines: Line[];
}
export interface Snapshot {
  syncedAt?: string;
  company?: string;
  companyProfile?: {
    name: string;
    shortName?: string | null;
    taxNumber?: string | null;
    baseCurrency?: string;
    address?: { street?: string; city?: string; postalCode?: string; country?: string } | null;
  };
  customers?: {
    id: string;
    code: string | null;
    name: string;
    status: string;
    taxNumber?: string | null;
    billingAddress?: { city?: string } | null;
  }[];
  items: {
    id: string;
    code: string | null;
    name: string;
    stocked: boolean;
    sellable: boolean;
    baseUnit: string;
    defaultSalesUnit: string;
    status: string;
    taxRate: number | null;
    prices: { wholesale: number | null; retail: number | null; purchase: number | null };
  }[];
  suppliers: { id: string; code: string | null; name: string; billingAddress?: { city?: string } | null }[];
  docs: Record<"salesInvoices" | "salesCreditNotes" | "goodsReceipts" | "purchaseOrders", Record<string, Doc>> &
    Partial<Record<"salesQuotations" | "salesOrders", Record<string, Doc>>>;
}

let cache: { mtime: number; data: Snapshot } | null = null;

export async function loadSnapshot(): Promise<Snapshot | null> {
  try {
    const { mtimeMs } = await stat(SNAPSHOT);
    if (!cache || cache.mtime !== mtimeMs) cache = { mtime: mtimeMs, data: JSON.parse(await readFile(SNAPSHOT, "utf8")) };
    return cache.data;
  } catch {
    return null;
  }
}

const DAY = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));

function periodRange(key: StockPeriod, today = new Date()) {
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  if (key === "last_month") {
    const from = new Date(Date.UTC(y, m - 1, 1));
    const to = new Date(Date.UTC(y, m, 0));
    const prevFrom = new Date(Date.UTC(y, m - 2, 1));
    const prevTo = new Date(Date.UTC(y, m - 1, 0));
    return { from: ymd(from), to: ymd(to), prevFrom: ymd(prevFrom), prevTo: ymd(prevTo) };
  }
  const months = key === "3m" ? 3 : 12;
  const to = new Date(Date.UTC(y, m, today.getUTCDate()));
  const from = new Date(Date.UTC(y, m - months, today.getUTCDate() + 1));
  const prevTo = new Date(from.getTime() - DAY);
  const prevFrom = new Date(Date.UTC(y, m - 2 * months, today.getUTCDate() + 1));
  return { from: ymd(from), to: ymd(to), prevFrom: ymd(prevFrom), prevTo: ymd(prevTo) };
}

const inRange = (d: string, from: string, to: string) => d >= from && d <= to;

export async function computeRecommendations(periodKey: StockPeriod = "last_month") {
  const snap = await loadSnapshot();
  if (!snap) return null;

  const { from, to, prevFrom, prevTo } = periodRange(periodKey);
  const periodDays = days(from, to) + 1;
  const items = new Map(snap.items.map((i) => [i.id, i]));
  const docs = (k: keyof Snapshot["docs"]) => Object.values(snap.docs[k] ?? {});

  // ---- Sales: per item quantity & revenue (MKD) for this and the previous period; all-time sold.
  const sales = new Map<string, { qty: number; revenue: number; prevRevenue: number; prevQty: number }>();
  const soldAllTime = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

  for (const inv of docs("salesInvoices")) {
    const rate = inv.exchangeRate || 1;
    for (const l of inv.lines) {
      if (!l.item) continue;
      add(soldAllTime, l.item.id, l.quantity);
      const s = sales.get(l.item.id) ?? { qty: 0, revenue: 0, prevRevenue: 0, prevQty: 0 };
      if (inRange(inv.documentDate, from, to)) {
        s.qty += l.quantity;
        s.revenue += l.amountExclTax * rate;
      } else if (inRange(inv.documentDate, prevFrom, prevTo)) {
        s.prevQty += l.quantity;
        s.prevRevenue += l.amountExclTax * rate;
      }
      sales.set(l.item.id, s);
    }
  }
  const returned = new Map<string, number>();
  for (const cn of docs("salesCreditNotes")) for (const l of cn.lines) if (l.item) add(returned, l.item.id, l.quantity);

  // ---- Purchases: received quantities, and unit prices per supplier & item.
  const receivedAllTime = new Map<string, number>();
  const priceBySupplierItem = new Map<string, Map<string, { qty: number; value: number }>>();
  const receiptsBySupplier = new Map<string, number>();
  const receiptsById = new Map<string, Doc>();
  for (const r of docs("goodsReceipts")) {
    receiptsById.set(r.id, r);
    const rate = r.exchangeRate || 1;
    if (r.supplier) receiptsBySupplier.set(r.supplier.id, (receiptsBySupplier.get(r.supplier.id) ?? 0) + 1);
    for (const l of r.lines) {
      if (!l.item) continue;
      add(receivedAllTime, l.item.id, l.quantity);
      if (!r.supplier || l.quantity <= 0) continue;
      const bySup = priceBySupplierItem.get(l.item.id) ?? new Map();
      const p = bySup.get(r.supplier.id) ?? { qty: 0, value: 0 };
      p.qty += l.quantity;
      p.value += l.amountExclTax * rate;
      bySup.set(r.supplier.id, p);
      priceBySupplierItem.set(l.item.id, bySup);
    }
  }

  // ---- Supplier delivery & reliability from purchase orders → linked goods receipts.
  const poStats = new Map<string, { lead: number[]; onTime: number; total: number; ordered: number; received: number }>();
  for (const po of docs("purchaseOrders")) {
    if (!po.supplier) continue;
    const st = poStats.get(po.supplier.id) ?? { lead: [], onTime: 0, total: 0, ordered: 0, received: 0 };
    const receipts = (po.links?.deliveryIds ?? []).map((id) => receiptsById.get(id)).filter((r): r is Doc => Boolean(r));
    st.ordered += po.lines.reduce((s, l) => s + Math.max(0, l.quantity), 0);
    st.received += receipts.reduce((s, r) => s + r.lines.reduce((t, l) => t + Math.max(0, l.quantity), 0), 0);
    st.total += 1;
    if (receipts.length) {
      const first = receipts.map((r) => r.documentDate).sort()[0];
      st.lead.push(Math.max(0, days(po.documentDate, first)));
      const promised = po.requestedDeliveryDate || po.dueDate;
      if (!promised || first <= promised) st.onTime += 1;
    }
    poStats.set(po.supplier.id, st);
  }

  // ---- Supplier scores.
  const supplierById = new Map(snap.suppliers.map((s) => [s.id, s]));
  const activeSupplierIds = new Set([...receiptsBySupplier.keys(), ...poStats.keys()]);
  const suppliers: (SupplierScore & { id: string })[] = [];
  for (const id of activeSupplierIds) {
    const sup = supplierById.get(id);
    // price: for each item this supplier delivered, cheapest supplier's unit price ÷ this supplier's
    const ratios: number[] = [];
    const itemsSupplied: string[] = [];
    for (const [itemId, bySup] of priceBySupplierItem) {
      const mine = bySup.get(id);
      if (!mine || mine.qty <= 0) continue;
      itemsSupplied.push(items.get(itemId)?.code ?? itemId);
      const unit = mine.value / mine.qty;
      const cheapest = Math.min(...[...bySup.values()].map((p) => p.value / p.qty).filter((v) => v > 0));
      if (unit > 0 && Number.isFinite(cheapest)) ratios.push(cheapest / unit);
    }
    const st = poStats.get(id);
    const avgLead = st?.lead.length ? st.lead.reduce((a, b) => a + b, 0) / st.lead.length : null;
    const onTimeRate = st && st.lead.length ? st.onTime / st.lead.length : null;
    const fillRate = st && st.ordered > 0 ? Math.min(1, st.received / st.ordered) : null;

    const priceScore = ratios.length ? Math.round(clamp((ratios.reduce((a, b) => a + b, 0) / ratios.length) * 100)) : 70;
    const deliveryScore = avgLead === null ? 70 : Math.round(clamp(100 - Math.max(0, avgLead - 1) * 6, 20));
    const reliabilityScore =
      onTimeRate === null && fillRate === null
        ? Math.round(clamp(60 + (receiptsBySupplier.get(id) ?? 0) * 2, 0, 85)) // only receipt history: more deliveries → more trust
        : Math.round(clamp(100 * (0.6 * (onTimeRate ?? fillRate ?? 0) + 0.4 * (fillRate ?? onTimeRate ?? 0))));

    // Little history = little evidence: pull scores toward a neutral 70 until there are several receipts.
    const n = receiptsBySupplier.get(id) ?? 0;
    const trust = n / (n + 3);
    const shrink = (score: number) => Math.round(70 + (score - 70) * trust);

    suppliers.push({
      id,
      code: sup?.code ?? id.slice(0, 8),
      name: sup?.name?.trim() ?? "Unknown supplier",
      city: sup?.billingAddress?.city ?? "",
      priceScore: shrink(priceScore),
      deliveryScore: shrink(deliveryScore),
      reliabilityScore: shrink(reliabilityScore),
      overallScore: shrink(0.4 * priceScore + 0.3 * deliveryScore + 0.3 * reliabilityScore),
      avgLeadTimeDays: avgLead === null ? null : round(avgLead),
      onTimeRate: onTimeRate === null ? null : round(onTimeRate, 2),
      receipts: receiptsBySupplier.get(id) ?? 0,
      itemsSupplied,
    });
  }
  suppliers.sort((a, b) => b.overallScore - a.overallScore);

  // ---- Top sellers.
  const topSellers: TopSeller[] = [...sales.entries()]
    .filter(([, s]) => s.revenue > 0 || s.qty > 0)
    .map(([id, s]) => {
      const item = items.get(id);
      return {
        itemCode: item?.code ?? id.slice(0, 8),
        name: item?.name ?? "Unknown item",
        unit: item?.baseUnit ?? "",
        quantitySold: round(s.qty, 2),
        revenue: round(s.revenue, 2),
        // capped so a near-empty previous period doesn't show +29900%
        changePct: s.prevRevenue > 0 ? round(clamp(((s.revenue - s.prevRevenue) / s.prevRevenue) * 100, -100, 999)) : 100,
      };
    })
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  // ---- Restock suggestions for stocked items sold in the period.
  const TARGET_DAYS = 30;
  const restock: RestockSuggestion[] = [];
  for (const [id, s] of sales) {
    const item = items.get(id);
    if (!item?.stocked || s.qty <= 0) continue;
    const onHand = (receivedAllTime.get(id) ?? 0) - (soldAllTime.get(id) ?? 0) + (returned.get(id) ?? 0);
    const inStock = Math.max(0, onHand);
    const avgDaily = s.qty / periodDays;
    const cover = avgDaily > 0 ? inStock / avgDaily : 999;

    // best supplier for this item: highest overall score among those who delivered it, else best overall
    const bySup = priceBySupplierItem.get(id);
    const candidates = suppliers.filter((sp) => bySup?.has(sp.id));
    const best = candidates[0] ?? suppliers[0];
    const lead = best?.avgLeadTimeDays ?? 7;

    const suggested = Math.max(0, Math.ceil(avgDaily * (TARGET_DAYS + lead) - inStock));
    const priority: RestockSuggestion["priority"] = cover <= lead + 7 ? "high" : cover <= 21 ? "medium" : "low";
    restock.push({
      itemCode: item.code ?? id.slice(0, 8),
      name: item.name,
      unit: item.baseUnit,
      inStock: round(inStock, 2),
      avgDailySales: round(avgDaily, 2),
      daysOfCover: round(Math.min(cover, 999)),
      suggestedQty: suggested,
      priority,
      bestSupplierCode: best?.code ?? "",
      stockEstimated: true,
    });
  }
  restock.sort((a, b) => a.daysOfCover - b.daysOfCover);

  // ---- Price comparison: per product, each supplier's median unit price over all goods receipts.
  const offers = new Map<string, Map<string, { prices: { date: string; price: number }[] }>>();
  for (const r of docs("goodsReceipts")) {
    if (!r.supplier) continue;
    const rate = r.exchangeRate || 1;
    for (const l of r.lines) {
      if (!l.item || l.quantity <= 0 || l.amountExclTax <= 0) continue;
      const bySup = offers.get(l.item.id) ?? new Map();
      const o = bySup.get(r.supplier.id) ?? { prices: [] };
      o.prices.push({ date: r.documentDate, price: (l.amountExclTax * rate) / l.quantity });
      bySup.set(r.supplier.id, o);
      offers.set(l.item.id, bySup);
    }
  }
  const median = (xs: number[]) => {
    const a = [...xs].sort((x, y) => x - y);
    const m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };
  const supCode = (id: string) => suppliers.find((sp) => sp.id === id)?.code ?? supplierById.get(id)?.code ?? id.slice(0, 8);
  const priceComparison: PriceComparison[] = [];
  for (const [itemId, bySup] of offers) {
    if (bySup.size < 2) continue;
    const item = items.get(itemId);
    const list = [...bySup.entries()]
      .map(([supId, o]) => {
        const last = [...o.prices].sort((a, b) => b.date.localeCompare(a.date))[0];
        return {
          supplierCode: supCode(supId),
          supplierName: supplierById.get(supId)?.name.trim() ?? "Unknown supplier",
          medianPrice: round(median(o.prices.map((p) => p.price)), 2),
          lastPrice: round(last.price, 2),
          lastDate: last.date,
          receipts: o.prices.length,
        };
      })
      .sort((a, b) => a.medianPrice - b.medianPrice);
    const hi = list[list.length - 1].medianPrice;
    priceComparison.push({
      itemCode: item?.code ?? itemId.slice(0, 8),
      name: item?.name ?? "Unknown item",
      unit: item?.baseUnit ?? "",
      offers: list,
      savingPct: hi > 0 ? round(((hi - list[0].medianPrice) / hi) * 100) : 0,
    });
  }
  priceComparison.sort((a, b) => b.savingPct - a.savingPct);

  return {
    data: {
      period: { from, to, key: periodKey },
      priceComparison,
      summary: buildSummary(topSellers, restock, suppliers),
      topSellers,
      restock,
      suppliers: suppliers.map((sp) => {
        const { id, ...rest } = sp;
        void id; // internal only
        return rest;
      }),
    } satisfies StockRecommendations,
    syncedAt: snap.syncedAt,
    company: snap.company,
  };
}

function buildSummary(top: TopSeller[], restock: RestockSuggestion[], suppliers: SupplierScore[]) {
  if (top.length === 0) return "No invoiced sales in this period. Try a longer period.";
  const total = top.reduce((s, t) => s + t.revenue, 0);
  const lead = top.slice(0, 2);
  const share = total > 0 ? Math.round((lead.reduce((s, t) => s + t.revenue, 0) / total) * 100) : 0;
  const parts = [`${lead.map((t) => t.name).join(" and ")} brought in ${share}% of revenue from the top items.`];
  const urgent = restock.find((r) => r.priority === "high" && r.suggestedQty > 0);
  if (urgent) {
    const sup = suppliers.find((s) => s.code === urgent.bestSupplierCode);
    parts.push(
      `${urgent.name} covers about ${fmtNum(urgent.daysOfCover, 0)} days of sales: order ${fmtNum(urgent.suggestedQty)} ${urgent.unit}${
        sup ? ` from ${sup.name} (score ${sup.overallScore})` : ""
      }.`,
    );
  } else {
    parts.push("No item is close to running out at the current pace.");
  }
  if (suppliers[0]) parts.push(`${suppliers[0].name} is the best supplier overall on price, delivery and reliability.`);
  return parts.join(" ");
}

export interface StockMovement {
  id: string;
  date: string;
  direction: "in" | "out";
  type: "Goods receipt" | "Sales invoice" | "Customer return";
  document: string;
  partner: string;
  itemCode: string;
  item: string;
  quantity: number;
  unit: string;
}

/** Recent stock movements: goods receipts and returns in, invoiced sales out. */
export async function getStockMovements(limit = 60): Promise<StockMovement[] | null> {
  const snap = await loadSnapshot();
  if (!snap) return null;
  const out: StockMovement[] = [];
  const push = (d: Doc, kind: "receipt" | "invoice" | "return") => {
    for (const [i, l] of d.lines.entries()) {
      if (!l.item || !l.quantity) continue;
      out.push({
        id: `${d.id}-${i}`,
        date: d.documentDate,
        direction: kind === "invoice" ? "out" : "in",
        type: kind === "receipt" ? "Goods receipt" : kind === "invoice" ? "Sales invoice" : "Customer return",
        document: d.number ?? "—",
        partner: (kind === "receipt" ? d.supplier?.name : d.customer?.name)?.trim() ?? "—",
        itemCode: l.item.code ?? "",
        item: l.item.name,
        quantity: l.quantity,
        unit: l.unit,
      });
    }
  };
  for (const d of Object.values(snap.docs.goodsReceipts ?? {})) push(d, "receipt");
  for (const d of Object.values(snap.docs.salesInvoices ?? {})) push(d, "invoice");
  for (const d of Object.values(snap.docs.salesCreditNotes ?? {})) push(d, "return");
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.document.localeCompare(b.document)).slice(0, limit);
}
