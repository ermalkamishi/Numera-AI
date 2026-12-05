import { connection } from "next/server";
import { mockStockRecommendations } from "@/lib/mock";
import { N8N, callWebhook } from "@/lib/n8n";
import { computeRecommendations } from "@/lib/stockAnalysis";
import type { ApiMeta, StockPeriod, StockRecommendations } from "@/lib/types";

const PERIODS: StockPeriod[] = ["last_month", "3m", "12m"];

// Returns top sellers, restock suggestions and supplier scores for a period.
// Source, in order: the n8n workflow → the local Numera snapshot → built-in demo data.
export async function GET(request: Request) {
  await connection(); // always run at request time
  const asked = new URL(request.url).searchParams.get("period") as StockPeriod | null;
  const period: StockPeriod = asked && PERIODS.includes(asked) ? asked : "last_month";

  if (N8N.stock) {
    try {
      const data = await callWebhook<StockRecommendations>(N8N.stock, JSON.stringify({ period }), "application/json");
      return Response.json({ data, meta: { mode: "live", note: "From the n8n workflow." } satisfies ApiMeta });
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : "n8n workflow failed" }, { status: 502 });
    }
  }

  const computed = await computeRecommendations(period);
  if (computed) {
    const synced = computed.syncedAt ? new Date(computed.syncedAt).toLocaleString("en-GB") : "unknown";
    return Response.json({
      data: computed.data,
      meta: {
        mode: "live",
        note: `Computed from ${computed.company ?? "Numera"} data synced ${synced}. Stock is estimated: received − sold.`,
      } satisfies ApiMeta,
    });
  }

  await new Promise((r) => setTimeout(r, 900));
  return Response.json({
    data: { ...mockStockRecommendations(), period: { ...mockStockRecommendations().period, key: period } },
    meta: { mode: "mock", note: "No Numera snapshot yet — run `npm run sync:numera`. Showing demo data." } satisfies ApiMeta,
  });
}
