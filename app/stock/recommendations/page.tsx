import { PageHeader } from "@/components/PageHeader";
import { StockRecommendationsView } from "@/components/stock/StockRecommendationsView";

export default function Page() {
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Reports", href: "/" }, { label: "Inventory", href: "/" }, { label: "Stock & Supplier Recommendations" }]}
        title="Stock & Supplier Recommendations"
        subtitle="Based on last month's sales: what sells best, what to restock and which supplier to order from."
      />
      <StockRecommendationsView />
    </>
  );
}
