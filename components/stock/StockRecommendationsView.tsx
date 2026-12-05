"use client";

import { useCallback, useEffect, useState } from "react";
import { Award, Clock, Loader2, RefreshCw, ShieldCheck, Sparkles, Tag, TrendingDown, TrendingUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ApiMeta, StockPeriod, StockRecommendations, SupplierScore } from "@/lib/types";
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

export function StockRecommendationsView() {
  const [data, setData] = useState<StockRecommendations | null>(null);
  const [meta, setMeta] = useState<ApiMeta>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<StockPeriod>("last_month");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/stock/recommendations?period=${period}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to load");
      setData(json.data);
      setMeta(json.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    load();
  }, [load]);

  if (!data) {
    return (
      <div className="card flex flex-col items-center gap-3 px-6 py-16 text-center">
        {error ? (
          <>
            <p className="text-sm text-red-600">{error}</p>
            <button className="btn btn-ghost" onClick={load}>
              <RefreshCw className="size-4" /> Retry
            </button>
          </>
        ) : (
          <>
            <Loader2 className="size-7 animate-spin text-brand-600" />
            <p className="text-sm text-gray-500">Analyzing last month&apos;s sales, stock and supplier history…</p>
          </>
        )}
      </div>
    );
  }

  const supplierByCode = new Map(data.suppliers.map((s) => [s.code, s]));
  const bestSupplier = [...data.suppliers].sort((a, b) => b.overallScore - a.overallScore)[0];
  const totalRevenue = data.topSellers.reduce((s, t) => s + t.revenue, 0);
  const estimated = data.restock.some((r) => r.stockEstimated);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex flex-wrap items-center gap-6 text-sm">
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
          <span>
            <span className="text-gray-500">Period </span>
            <span className="font-medium">{data.period.from} → {data.period.to}</span>
          </span>
          <span>
            <span className="text-gray-500">Revenue (top items) </span>
            <span className="num font-medium">{fmtMoney(totalRevenue)}</span>
          </span>
          <span>
            <span className="text-gray-500">Items to restock </span>
            <span className="font-medium">{data.restock.filter((r) => r.priority !== "low").length}</span>
          </span>
        </div>
        <div className="flex items-center gap-3">
          <ModeBadge mode={meta?.mode} note={meta?.note} />
          <button className="btn btn-ghost" onClick={load} disabled={loading}>
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> Re-run analysis
          </button>
        </div>
      </div>

      {/* AI summary */}
      <div className="rounded-xl border border-brand-200 bg-brand-50 px-5 py-4">
        <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-brand-700">
          <Sparkles className="size-4" /> Summary
        </p>
        <p className="text-sm leading-relaxed text-gray-700">{data.summary}</p>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        {/* Top sellers table */}
        <section className="card overflow-hidden">
          <h2 className="border-b border-line px-5 py-4 font-semibold text-gray-900">Top sellers</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-gray-500">
                <th className="px-5 py-2.5 font-medium">Item</th>
                <th className="px-3 py-2.5 text-right font-medium">Quantity</th>
                <th className="px-3 py-2.5 text-right font-medium">Revenue</th>
                <th className="px-5 py-2.5 text-right font-medium">vs prev.</th>
              </tr>
            </thead>
            <tbody className="num">
              {data.topSellers.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-gray-500">No sales in this period — try a longer period.</td>
                </tr>
              )}
              {data.topSellers.map((t, i) => (
                <tr key={t.itemCode} className="border-b border-line last:border-0">
                  <td className="px-5 py-2.5">
                    <span className="mr-2 text-gray-400">{i + 1}</span>
                    <span className="font-medium text-gray-900">{t.name}</span>
                    <span className="ml-2 text-xs text-gray-500">{t.itemCode}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {fmtNum(t.quantitySold)} <span className="text-gray-500">{t.unit}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right">{fmtMoney(t.revenue)}</td>
                  <td className={`px-5 py-2.5 text-right ${t.changePct >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                    <span className="inline-flex items-center gap-1">
                      {t.changePct >= 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
                      {t.changePct > 0 ? "+" : ""}
                      {fmtNum(t.changePct, 1)}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Revenue chart */}
        <section className="card p-5">
          <h2 className="mb-4 font-semibold text-gray-900">Revenue by item</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.topSellers} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid horizontal={false} stroke="#eef0f3" strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                  tick={{ fontSize: 12, fill: "#6b7280" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12, fill: "#374151" }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v) => fmtMoney(Number(v))} cursor={{ fill: "#f4f4ff" }} />
                <Bar dataKey="revenue" name="Revenue" fill="#5148e5" radius={[0, 4, 4, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Restock */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-4">
          <h2 className="font-semibold text-gray-900">What to restock</h2>
          {estimated && (
            <span className="text-xs text-gray-500">In stock is estimated from Numera: goods received − sold + returns (opening stock not included).</span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-gray-500">
                <th className="px-5 py-2.5 font-medium">Item</th>
                <th className="px-3 py-2.5 text-right font-medium">In stock</th>
                <th className="px-3 py-2.5 text-right font-medium">Avg / day</th>
                <th className="px-3 py-2.5 font-medium">Days of cover</th>
                <th className="px-3 py-2.5 text-right font-medium">Order qty</th>
                <th className="px-3 py-2.5 font-medium">Order from</th>
                <th className="px-5 py-2.5 font-medium">Priority</th>
              </tr>
            </thead>
            <tbody className="num">
              {data.restock.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-gray-500">No stocked items were sold in this period.</td>
                </tr>
              )}
              {data.restock.map((r) => {
                const sup = supplierByCode.get(r.bestSupplierCode);
                const cover = Math.min(r.daysOfCover / 30, 1);
                return (
                  <tr key={r.itemCode} className="border-b border-line last:border-0">
                    <td className="px-5 py-3">
                      <span className="font-medium text-gray-900">{r.name}</span>
                      <span className="ml-2 text-xs text-gray-500">{r.itemCode}</span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      {fmtNum(r.inStock)} <span className="text-gray-500">{r.unit}</span>
                    </td>
                    <td className="px-3 py-3 text-right">{fmtNum(r.avgDailySales, 1)}</td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-24 rounded-full bg-gray-100">
                          <div
                            className={`h-1.5 rounded-full ${r.daysOfCover < 7 ? "bg-red-500" : r.daysOfCover < 15 ? "bg-amber-500" : "bg-emerald-500"}`}
                            style={{ width: `${cover * 100}%` }}
                          />
                        </div>
                        <span>{r.daysOfCover >= 999 ? "—" : `${fmtNum(r.daysOfCover, 1)} d`}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-gray-900">
                      {fmtNum(r.suggestedQty)} <span className="font-normal text-gray-500">{r.unit}</span>
                    </td>
                    <td className="px-3 py-3">{sup?.name ?? r.bestSupplierCode}</td>
                    <td className="px-5 py-3">
                      <span className={`rounded-md px-2 py-0.5 text-xs font-medium capitalize ${priorityStyle[r.priority]}`}>{r.priority}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Suppliers */}
      <section>
        <h2 className="mb-3 font-semibold text-gray-900">Supplier comparison</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[...data.suppliers]
            .sort((a, b) => b.overallScore - a.overallScore)
            .map((s) => (
              <SupplierCard key={s.code} s={s} best={s.code === bestSupplier?.code} />
            ))}
        </div>
      </section>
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
        <div>
          <p className="font-semibold text-gray-900">{s.name}</p>
          <p className="text-xs text-gray-500">
            {s.code} · {s.city}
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
