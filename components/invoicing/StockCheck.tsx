"use client";

import { useEffect, useState } from "react";
import { Award, CheckCircle2, CircleAlert, Loader2, PackageSearch, TriangleAlert } from "lucide-react";
import type { ApiMeta, RestockSuggestion, StockRecommendations, SupplierScore } from "@/lib/types";
import { ModeBadge } from "@/components/PageHeader";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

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

  if (error) {
    return (
      <Alert variant="destructive">
        <CircleAlert />
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  if (!data) {
    return (
      <Card>
        <CardContent className="flex items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-primary" />
          Checking stock and suppliers for the invoiced items…
        </CardContent>
      </Card>
    );
  }

  const codes = new Set(itemCodes.map((c) => c.toLowerCase()));
  const forInvoice = data.restock.filter((r) => codes.has(r.itemCode.toLowerCase()));
  const rows = forInvoice.length ? forInvoice : data.restock.filter((r) => r.priority !== "low").slice(0, 4);
  const suppliers = new Map(data.suppliers.map((s) => [s.code, s]));
  const needsOrder = rows.filter((r) => r.suggestedQty > 0);

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle className="flex items-center gap-2 text-base">
          <PackageSearch className="size-4 text-primary" />
          Stock &amp; supplier check
          <Badge variant="secondary" className="rounded-md bg-accent font-medium text-accent-foreground">
            ran automatically
          </Badge>
        </CardTitle>
        <CardAction>
          <ModeBadge mode={meta?.mode} note={meta?.note} />
        </CardAction>
      </CardHeader>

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
    </Card>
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
        <Badge variant="outline" className={cn("rounded-md border-transparent capitalize", priorityStyle[r.priority])}>
          {r.priority}
        </Badge>
      </td>
    </tr>
  );
}
