"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  BadgePercent,
  Clock,
  Flame,
  Loader2,
  PackageX,
  RefreshCw,
  ShieldCheck,
  Tag,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ApiMeta, StockPeriod, StockRecommendations, SupplierScore } from "@/lib/types";
import type { StockMovement } from "@/lib/stockAnalysis";
import { ModeBadge } from "@/components/PageHeader";
import { fmtMoney, fmtNum } from "@/lib/format";

const PERIODS: { id: StockPeriod; label: string }[] = [
  { id: "last_month", label: "Last month" },
  { id: "3m", label: "3 months" },
  { id: "12m", label: "12 months" },
];

const priorityStyle = {
  high: "bg-red-50 text-red-700",
  medium: "bg-amber-50 text-amber-700",
  low: "bg-gray-100 text-gray-600",
};

export function StockMovementsView({ movements }: { movements: StockMovement[] | null }) {
  const [period, setPeriod] = useState<StockPeriod>("3m");
  const [data, setData] = useState<StockRecommendations | null>(null);
  const [meta, setMeta] = useState<ApiMeta>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // The stock & supplier automation runs by itself when the page opens (and when the period changes).
  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/stock/recommendations?period=${period}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Analysis failed");
      setData(json.data);
      setMeta(json.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- automatic analysis on open
    run();
  }, [run]);

  const suppliers = new Map((data?.suppliers ?? []).map((s) => [s.code, s]));
  const toRestock = (data?.restock ?? []).filter((r) => r.suggestedQty > 0 || r.priority !== "low");
  const best = data?.suppliers[0];
  const topSaving = data?.priceComparison?.[0];

  return (
    <div className="space-y-5">
      {/* Automation header */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-4 px-5 py-4">
          
          <div className="min-w-0 flex-1">
            <p className="font-medium text-gray-900">Stock &amp; supplier recommendations</p>
            <p className="text-sm text-gray-500">
              {loading
                ? "Analysing sales, stock and supplier history…"
                : data
                  ? `Ran automatically for ${data.period.from} – ${data.period.to}.`
                  : "Could not run the analysis."}
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-line p-0.5">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                onClick={() => setPeriod(p.id)}
                disabled={loading}
                className={`rounded-md px-3 py-1.5 text-sm ${period === p.id ? "bg-gray-100 font-medium text-gray-900" : "text-gray-500 hover:text-gray-800"}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <ModeBadge mode={meta?.mode} note={meta?.note} />
          <button className="btn btn-ghost" onClick={run} disabled={loading} aria-label="Run again">
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
        {data && <p className="border-t border-brand-100 bg-brand-50/60 px-5 py-3 text-sm leading-relaxed text-gray-700">{data.summary}</p>}
        {error && <p className="border-t border-red-100 bg-red-50 px-5 py-3 text-sm text-red-700">{error}</p>}
      </div>

      {data && (
        <>
          {/* KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={PackageX} tone="red" title="Need restocking" value={String(toRestock.filter((r) => r.suggestedQty > 0).length)}>
              {toRestock[0] ? `Most urgent: ${toRestock[0].name}` : "Nothing urgent"}
            </Kpi>
            <Kpi icon={Flame} tone="amber" title="Best seller" value={data.topSellers[0]?.name ?? "—"}>
              {data.topSellers[0] ? fmtMoney(data.topSellers[0].revenue) : "No sales in this period"}
            </Kpi>
            <Kpi icon={BadgePercent} tone="emerald" title="Biggest price gap" value={topSaving ? `${fmtNum(topSaving.savingPct, 0)}%` : "—"}>
              {topSaving ? `${topSaving.name}: ${topSaving.offers[0].supplierName} is cheapest` : "No product bought from 2+ suppliers"}
            </Kpi>
            <Kpi icon={Award} tone="brand" title="Best supplier overall" value={best?.name ?? "—"}>
              {best ? `Score ${best.overallScore} · price, delivery, reliability` : ""}
            </Kpi>
          </div>

          {/* 1. Restock */}
          <Section icon={PackageX} title="Products to restock" note="In stock is estimated: goods received − sold + returns (opening stock not in the API).">
            <table className="num w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-gray-500">
                  <th className="px-5 py-2.5 font-medium">Product</th>
                  <th className="px-3 py-2.5 text-right font-medium">In stock</th>
                  <th className="px-3 py-2.5 text-right font-medium">Sold / day</th>
                  <th className="px-3 py-2.5 font-medium">Lasts</th>
                  <th className="px-3 py-2.5 text-right font-medium">Order</th>
                  <th className="px-3 py-2.5 font-medium">Order from</th>
                  <th className="px-5 py-2.5 font-medium">Priority</th>
                </tr>
              </thead>
              <tbody>
                {data.restock.length === 0 && <Empty cols={7} text="No stocked products were sold in this period." />}
                {data.restock.map((r) => {
                  const sup = suppliers.get(r.bestSupplierCode);
                  return (
                    <tr key={r.itemCode} className="border-b border-line last:border-0">
                      <td className="px-5 py-3">
                        <span className="font-medium text-gray-900">{r.name}</span>
                        <span className="ml-2 text-xs text-gray-500">{r.itemCode}</span>
                      </td>
                      <td className="px-3 py-3 text-right">
                        {fmtNum(r.inStock)} <span className="text-gray-500">{r.unit}</span>
                      </td>
                      <td className="px-3 py-3 text-right">{fmtNum(r.avgDailySales, 2)}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 rounded-full bg-gray-100">
                            <div
                              className={`h-1.5 rounded-full ${r.daysOfCover < 7 ? "bg-red-500" : r.daysOfCover < 15 ? "bg-amber-500" : "bg-emerald-500"}`}
                              style={{ width: `${Math.min(r.daysOfCover / 30, 1) * 100}%` }}
                            />
                          </div>
                          <span>{r.daysOfCover >= 999 ? "90+ d" : `${fmtNum(r.daysOfCover, 0)} d`}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-gray-900">
                        {r.suggestedQty > 0 ? (
                          <>
                            {fmtNum(r.suggestedQty)} <span className="font-normal text-gray-500">{r.unit}</span>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-3">{sup?.name ?? "—"}</td>
                      <td className="px-5 py-3">
                        <span className={`rounded-md px-2 py-0.5 text-xs font-medium capitalize ${priorityStyle[r.priority]}`}>{r.priority}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Section>

          {/* 2. Best sellers */}
          <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
            <Section icon={Flame} title="Selling the most">
              <table className="num w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-gray-500">
                    <th className="px-5 py-2.5 font-medium">Product</th>
                    <th className="px-3 py-2.5 text-right font-medium">Sold</th>
                    <th className="px-3 py-2.5 text-right font-medium">Revenue</th>
                    <th className="px-5 py-2.5 text-right font-medium">vs prev.</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topSellers.length === 0 && <Empty cols={4} text="No sales in this period. Try a longer period." />}
                  {data.topSellers.map((t, i) => (
                    <tr key={t.itemCode} className="border-b border-line last:border-0">
                      <td className="px-5 py-2.5">
                        <span className="mr-2 text-gray-400">{i + 1}</span>
                        <span className="font-medium text-gray-900">{t.name}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {fmtNum(t.quantitySold, t.quantitySold % 1 ? 2 : 0)} <span className="text-gray-500">{t.unit}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right">{fmtMoney(t.revenue)}</td>
                      <td className={`px-5 py-2.5 text-right ${t.changePct >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                        <span className="inline-flex items-center gap-1">
                          {t.changePct >= 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
                          {t.changePct > 0 ? "+" : ""}
                          {fmtNum(t.changePct, 0)}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
            <div className="card p-5">
              <h3 className="mb-4 font-semibold text-gray-900">Revenue by product</h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.topSellers} layout="vertical" margin={{ left: 8, right: 16 }}>
                    <CartesianGrid horizontal={false} stroke="#eef0f3" strokeDasharray="3 3" />
                    <XAxis type="number" tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} tick={{ fontSize: 12, fill: "#6b7280" }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 12, fill: "#374151" }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v) => fmtMoney(Number(v))} cursor={{ fill: "#f4f4ff" }} />
                    <Bar dataKey="revenue" name="Revenue" fill="#5148e5" radius={[0, 4, 4, 0]} barSize={16} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* 3. Cheaper suppliers */}
          <Section icon={BadgePercent} title="Cheapest supplier per product" note="Median purchase price per unit across all goods receipts, so one-off prices don't distort it.">
            <table className="num w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-gray-500">
                  <th className="px-5 py-2.5 font-medium">Product</th>
                  <th className="px-3 py-2.5 font-medium">Cheapest supplier</th>
                  <th className="px-3 py-2.5 text-right font-medium">Median price</th>
                  <th className="px-3 py-2.5 font-medium">Other suppliers</th>
                  <th className="px-5 py-2.5 text-right font-medium">You save</th>
                </tr>
              </thead>
              <tbody>
                {(data.priceComparison ?? []).length === 0 && <Empty cols={5} text="No product has been bought from more than one supplier." />}
                {(data.priceComparison ?? []).map((p) => {
                  const [cheapest, ...others] = p.offers;
                  return (
                    <tr key={p.itemCode} className="border-b border-line align-top last:border-0">
                      <td className="px-5 py-3">
                        <span className="font-medium text-gray-900">{p.name}</span>
                        <span className="ml-2 text-xs text-gray-500">{p.itemCode}</span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                          <Award className="size-3.5" /> {cheapest.supplierName}
                        </span>
                        <span className="block text-xs text-gray-500">
                          {cheapest.receipts} receipts · last {fmtMoney(cheapest.lastPrice)} on {cheapest.lastDate}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-gray-900">
                        {fmtMoney(cheapest.medianPrice)}
                        <span className="block text-xs font-normal text-gray-500">per {p.unit}</span>
                      </td>
                      <td className="px-3 py-3">
                        {others.map((o) => {
                          const diff = cheapest.medianPrice > 0 ? ((o.medianPrice - cheapest.medianPrice) / cheapest.medianPrice) * 100 : 0;
                          return (
                            <span key={o.supplierCode} className="block text-gray-700">
                              {o.supplierName} <span className="text-gray-500">{fmtMoney(o.medianPrice)}</span>{" "}
                              <span className="text-xs text-red-600">+{fmtNum(diff, 0)}%</span>
                            </span>
                          );
                        })}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">{fmtNum(p.savingPct, 0)}%</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Section>

          {/* Supplier scorecards */}
          <section>
            <h3 className="mb-3 font-semibold text-gray-900">Suppliers: price, delivery and reliability</h3>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {data.suppliers.map((s, i) => (
                <SupplierCard key={s.code} s={s} best={i === 0} />
              ))}
            </div>
          </section>
        </>
      )}

      {/* Movement log */}
      <Section icon={ArrowDownLeft} title="Recent stock movements">
        <table className="num w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-gray-500">
              <th className="px-5 py-2.5 font-medium">Date</th>
              <th className="px-3 py-2.5 font-medium">Type</th>
              <th className="px-3 py-2.5 font-medium">Document</th>
              <th className="px-3 py-2.5 font-medium">Product</th>
              <th className="px-3 py-2.5 font-medium">Partner</th>
              <th className="px-5 py-2.5 text-right font-medium">Quantity</th>
            </tr>
          </thead>
          <tbody>
            {!movements?.length && <Empty cols={6} text="No movements yet. Run npm run sync:numera to load them." />}
            {movements?.map((m) => (
              <tr key={m.id} className="border-b border-line last:border-0">
                <td className="px-5 py-2.5 text-gray-600">{m.date}</td>
                <td className="px-3 py-2.5">
                  <span className={`inline-flex items-center gap-1 text-xs font-medium ${m.direction === "in" ? "text-emerald-700" : "text-sky-700"}`}>
                    {m.direction === "in" ? <ArrowDownLeft className="size-3.5" /> : <ArrowUpRight className="size-3.5" />}
                    {m.type}
                  </span>
                </td>
                <td className="px-3 py-2.5">{m.document}</td>
                <td className="px-3 py-2.5">
                  <span className="font-medium text-gray-900">{m.item}</span>
                  <span className="ml-2 text-xs text-gray-500">{m.itemCode}</span>
                </td>
                <td className="px-3 py-2.5 text-gray-600">{m.partner}</td>
                <td className={`px-5 py-2.5 text-right font-medium ${m.direction === "in" ? "text-emerald-700" : "text-gray-900"}`}>
                  {m.direction === "in" ? "+" : "−"}
                  {fmtNum(m.quantity, m.quantity % 1 ? 2 : 0)} <span className="font-normal text-gray-500">{m.unit}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

function Section({ icon: Icon, title, note, children }: { icon: typeof Tag; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-4">
        <h3 className="flex items-center gap-2 font-semibold text-gray-900">
          <Icon className="size-4 text-brand-600" /> {title}
        </h3>
        {note && <span className="text-xs text-gray-500">{note}</span>}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

function Empty({ cols, text }: { cols: number; text: string }) {
  return (
    <tr>
      <td colSpan={cols} className="px-5 py-8 text-center text-gray-500">
        {text}
      </td>
    </tr>
  );
}

const tones = {
  red: "bg-red-50 text-red-600",
  amber: "bg-amber-50 text-amber-600",
  emerald: "bg-emerald-50 text-emerald-600",
  brand: "bg-brand-50 text-brand-600",
};

function Kpi({ icon: Icon, tone, title, value, children }: { icon: typeof Tag; tone: keyof typeof tones; title: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="card p-5">
      <div className="mb-3 flex items-center gap-2 text-sm text-gray-500">
        <span className={`grid size-8 place-items-center rounded-lg ${tones[tone]}`}>
          <Icon className="size-4" />
        </span>
        {title}
      </div>
      <p className="truncate text-xl font-semibold text-gray-900">{value}</p>
      <p className="mt-1 truncate text-xs text-gray-500">{children}</p>
    </div>
  );
}

function SupplierCard({ s, best }: { s: SupplierScore; best: boolean }) {
  return (
    <div className={`card relative p-5 ${best ? "border-brand-500 ring-2 ring-brand-100" : ""}`}>
      {best && (
        <span className="absolute -top-2.5 right-4 inline-flex items-center gap-1 rounded-full bg-brand-600 px-2.5 py-0.5 text-xs font-medium text-white">
          <Award className="size-3.5" /> Best overall
        </span>
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-gray-900">{s.name}</p>
          <p className="text-xs text-gray-500">
            {[s.city, s.receipts !== undefined && `${s.receipts} deliveries`].filter(Boolean).join(" · ")}
          </p>
        </div>
        <span className="num text-2xl font-semibold text-brand-700">{s.overallScore}</span>
      </div>
      <div className="mt-4 space-y-2.5">
        <Score icon={Tag} label="Price" value={s.priceScore} />
        <Score icon={Clock} label="Delivery" value={s.deliveryScore} />
        <Score icon={ShieldCheck} label="Reliability" value={s.reliabilityScore} />
      </div>
      <div className="num mt-4 flex justify-between border-t border-line pt-3 text-xs text-gray-600">
        <span>Lead time {s.avgLeadTimeDays === null ? "n/a" : `${s.avgLeadTimeDays} d`}</span>
        <span>On time {s.onTimeRate === null ? "n/a" : `${Math.round(s.onTimeRate * 100)}%`}</span>
      </div>
    </div>
  );
}

function Score({ icon: Icon, label, value }: { icon: typeof Tag; label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <Icon className="size-4 text-gray-400" />
      <span className="w-20 text-gray-600">{label}</span>
      <div className="h-1.5 flex-1 rounded-full bg-gray-100">
        <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${value}%` }} />
      </div>
      <span className="num w-8 text-right font-medium">{value}</span>
    </div>
  );
}
