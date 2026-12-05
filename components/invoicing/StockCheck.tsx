"use client";

import { useEffect, useState } from "react";
import { Award, CheckCircle2, Loader2, PackageSearch, Sparkles, TriangleAlert } from "lucide-react";
import type { ApiMeta, RestockSuggestion, StockRecommendations, SupplierScore } from "@/lib/types";
import { ModeBadge } from "@/components/PageHeader";
import { fmtNum } from "@/lib/format";

const priorityStyle = {
  high: "bg-red-50 text-red-700",
  medium: "bg-amber-50 text-amber-700",
  low: "bg-emerald-50 text-emerald-700",
};

/**
 * Stock & supplier automation. Runs by itself (no button) for the items of an invoice that was
 * just created: how long their stock lasts, what to reorder and from which supplier.
 */
export function StockCheck({ itemCodes }: { itemCodes: string[] }) {
  const [data, setData] = useState<StockRecommendations | null>(null);
  const [meta, setMeta] = useState<ApiMeta>();
  const [error, setError] = useState<string | null>(null);
  const key = itemCodes.join("|");

  useEffect(() => {
    let alive = true;
    // 3 months gives a steadier sales pace than one month for this data set
    fetch("/api/stock/recommendations?period=3m", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? "Stock check failed");
        if (alive) {
          setData(j.data);
          setMeta(j.meta);
        }
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Stock check failed"));
    return () => {
      alive = false;
    };
  }, [key]);

  if (error) return <div className="card px-5 py-4 text-sm text-red-600">{error}</div>;
  if (!data) {
    return (
      <div className="card flex items-center gap-3 px-5 py-4 text-sm text-gray-600">
        <Loader2 className="size-4 animate-spin text-brand-600" />
        Checking stock and suppliers for the invoiced items…
      </div>
    );
  }

  const codes = new Set(itemCodes.map((c) => c.toLowerCase()));
  const forInvoice = data.restock.filter((r) => codes.has(r.itemCode.toLowerCase()));
  const rows = forInvoice.length ? forInvoice : data.restock.filter((r) => r.priority !== "low").slice(0, 4);
  const suppliers = new Map(data.suppliers.map((s) => [s.code, s]));
  const needsOrder = rows.filter((r) => r.suggestedQty > 0);

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="flex items-center gap-2">
          <PackageSearch className="size-4 text-brand-600" />
          <h3 className="font-semibold text-gray-900">Stock &amp; supplier check</h3>
          <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
             ran automatically
          </span>
        </div>
        <ModeBadge mode={meta?.mode} note={meta?.note} />
      </div>

      <div
        className={`flex gap-2 px-5 py-3 text-sm ${needsOrder.length ? "bg-amber-50/60 text-amber-800" : "bg-emerald-50/60 text-emerald-800"}`}
      >
        {needsOrder.length ? <TriangleAlert className="mt-0.5 size-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0" />}
        <span>
          {needsOrder.length
            ? `${needsOrder.length} item${needsOrder.length > 1 ? "s" : ""} should be reordered.`
            : forInvoice.length
              ? "Stock of the invoiced items is enough for the coming weeks."
              : "The invoiced items have no recent sales history. Items that need attention are shown instead."}{" "}
          {data.summary}
        </span>
      </div>

      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="num w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-gray-500">
                <th className="px-5 py-2.5 font-medium">Item</th>
                <th className="px-3 py-2.5 text-right font-medium">In stock*</th>
                <th className="px-3 py-2.5 text-right font-medium">Sold / day</th>
                <th className="px-3 py-2.5 text-right font-medium">Lasts</th>
                <th className="px-3 py-2.5 text-right font-medium">Reorder</th>
                <th className="px-3 py-2.5 font-medium">Best supplier</th>
                <th className="px-5 py-2.5 font-medium">Priority</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Row key={r.itemCode} r={r} supplier={suppliers.get(r.bestSupplierCode)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-line px-5 py-2.5 text-xs text-gray-500">
        * Estimated from Numera: goods received − sold + returns. Pace based on {data.period.from} – {data.period.to}.
      </p>
    </section>
  );
}

function Row({ r, supplier }: { r: RestockSuggestion; supplier?: SupplierScore }) {
  return (
    <tr className="border-b border-line last:border-0">
      <td className="px-5 py-3">
        <span className="font-medium text-gray-900">{r.name}</span>
        <span className="ml-2 text-xs text-gray-500">{r.itemCode}</span>
      </td>
      <td className="px-3 py-3 text-right">
        {fmtNum(r.inStock)} <span className="text-gray-500">{r.unit}</span>
      </td>
      <td className="px-3 py-3 text-right">{fmtNum(r.avgDailySales, 2)}</td>
      <td className="px-3 py-3 text-right">{r.daysOfCover >= 999 ? "90+ d" : `${fmtNum(r.daysOfCover, 0)} d`}</td>
      <td className="px-3 py-3 text-right font-semibold text-gray-900">
        {r.suggestedQty > 0 ? (
          <>
            {fmtNum(r.suggestedQty)} <span className="font-normal text-gray-500">{r.unit}</span>
          </>
        ) : (
          "—"
        )}
      </td>
      <td className="px-3 py-3">
        {supplier ? (
          <span className="inline-flex items-center gap-1.5">
            <Award className="size-3.5 text-brand-600" />
            {supplier.name}
            <span className="text-xs text-gray-500">
              score {supplier.overallScore}
              {supplier.avgLeadTimeDays !== null ? ` · ${supplier.avgLeadTimeDays} d delivery` : ""}
            </span>
          </span>
        ) : (
          <span className="text-gray-500">—</span>
        )}
      </td>
      <td className="px-5 py-3">
        <span className={`rounded-md px-2 py-0.5 text-xs font-medium capitalize ${priorityStyle[r.priority]}`}>{r.priority}</span>
      </td>
    </tr>
  );
}
