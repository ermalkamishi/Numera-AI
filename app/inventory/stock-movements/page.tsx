import { Suspense } from "react";
import { connection } from "next/server";
import { Loader2 } from "lucide-react";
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
          <div className="card flex h-64 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-brand-600" />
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
