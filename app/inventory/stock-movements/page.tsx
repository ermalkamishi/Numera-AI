import { Suspense } from "react";
import { connection } from "next/server";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import { StockMovementsView } from "@/components/stock/StockMovementsView";
import { getStockMovements } from "@/lib/stockAnalysis";

export default function Page() {
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Inventory", href: "/" }, { label: "Stock Movements" }]}
        title="Stock Movements"
        subtitle="What came in and went out, what to restock, what sells best and which supplier is cheapest."
      />
      <Suspense
        fallback={
          <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
            <Skeleton className="h-[520px] rounded-xl bg-card" />
            <Skeleton className="h-[520px] rounded-xl bg-card" />
          </div>
        }
      >
        <Movements />
      </Suspense>
    </>
  );
}

async function Movements() {
  await connection(); // read the Numera snapshot at request time
  return <StockMovementsView movements={await getStockMovements()} />;
}
