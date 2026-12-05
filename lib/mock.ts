// Demo data used whenever NUMERA_API_* or N8N_* env vars are not set,
// so the demo always runs end to end.
import type { DraftInvoice, StockRecommendations } from "./types";

function isoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export const mockCustomers = [
  { code: "Partner-COM-0000000008", name: "Alpha Trade DOO Skopje", city: "Skopje", taxId: "MK4030012345678" },
  { code: "Partner-COM-0000000005", name: "Nova Market DOOEL Bitola", city: "Bitola", taxId: "MK4002009876543" },
  { code: "A-095", name: "Vardar Foods DOO Veles", city: "Veles", taxId: "MK4021005551234" },
];

export const mockItems = [
  { code: "Item-MAT-4", name: "Ajvar BOM", unit: "kg", price: 400 },
  { code: "Item-MAT-8", name: "Sunflower Oil", unit: "l", price: 120 },
  { code: "Item-MAT-6", name: "Processed Pepper", unit: "kg", price: 260 },
  { code: "Item-MAT-11", name: "WIP B", unit: "pc", price: 185 },
  { code: "Shelly Pro 4PM", name: "Pro 4PM", unit: "pc", price: 1408 },
  { code: "Item-MAT-12", name: "Glass Jar 720ml", unit: "pc", price: 22 },
];

export function mockDraftInvoice(source: DraftInvoice["source"], hint?: string): DraftInvoice {
  const voice = source === "voice" || source === "text";
  return {
    customer: voice ? mockCustomers[1] : mockCustomers[0],
    invoiceDate: isoDate(0),
    dueDate: isoDate(15),
    currency: "MKD",
    lines: voice
      ? [
          { itemCode: "Item-MAT-4", description: "Ajvar BOM", quantity: 24, unit: "kg", unitPrice: 400, vatRate: 10 },
          { itemCode: "Item-MAT-8", description: "Sunflower Oil", quantity: 50, unit: "l", unitPrice: 120, vatRate: 10 },
        ]
      : [
          { itemCode: "Shelly Pro 4PM", description: "Pro 4PM smart relay", quantity: 46, unit: "pc", unitPrice: 1408, vatRate: 18 },
          { itemCode: "Item-MAT-6", description: "Processed Pepper", quantity: 12, unit: "kg", unitPrice: 260, vatRate: 10 },
          { itemCode: "Item-MAT-12", description: "Glass Jar 720ml", quantity: 300, unit: "pc", unitPrice: 22, vatRate: 18 },
        ],
    notes: hint ? `Source: ${hint}` : undefined,
    confidence: voice ? 0.86 : 0.93,
    source,
    warnings: voice
      ? ["Customer matched by spoken name “Nova Market” — please confirm."]
      : ["Due date not found in document — defaulted to 15 days."],
  };
}

export function mockStockRecommendations(): StockRecommendations {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const to = new Date(now.getFullYear(), now.getMonth(), 0);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  return {
    period: { from: fmt(from), to: fmt(to) },
    summary:
      "Ajvar and Sunflower Oil drove 58% of last month's revenue. Ajvar will run out in about 4 days at the current pace — order 180 kg from Agro Pelagonija, which is 6% cheaper than the alternative and delivered on time 96% of the time. Glass jars should be reordered together with Ajvar to avoid a production stop.",
    topSellers: [
      { itemCode: "Item-MAT-4", name: "Ajvar BOM", unit: "kg", quantitySold: 612, revenue: 244800, changePct: 18.4 },
      { itemCode: "Item-MAT-8", name: "Sunflower Oil", unit: "l", quantitySold: 1340, revenue: 160800, changePct: 6.1 },
      { itemCode: "Shelly Pro 4PM", name: "Pro 4PM", unit: "pc", quantitySold: 92, revenue: 129536, changePct: -4.3 },
      { itemCode: "Item-MAT-6", name: "Processed Pepper", unit: "kg", quantitySold: 310, revenue: 80600, changePct: 11.0 },
      { itemCode: "Item-MAT-12", name: "Glass Jar 720ml", unit: "pc", quantitySold: 2200, revenue: 48400, changePct: 22.7 },
      { itemCode: "Item-MAT-11", name: "WIP B", unit: "pc", quantitySold: 140, revenue: 25900, changePct: -12.5 },
    ],
    restock: [
      { itemCode: "Item-MAT-4", name: "Ajvar BOM", unit: "kg", inStock: 82, avgDailySales: 19.7, daysOfCover: 4.2, suggestedQty: 180, priority: "high", bestSupplierCode: "SUP-001" },
      { itemCode: "Item-MAT-12", name: "Glass Jar 720ml", unit: "pc", inStock: 520, avgDailySales: 71, daysOfCover: 7.3, suggestedQty: 1500, priority: "high", bestSupplierCode: "SUP-003" },
      { itemCode: "Item-MAT-8", name: "Sunflower Oil", unit: "l", inStock: 610, avgDailySales: 43.2, daysOfCover: 14.1, suggestedQty: 700, priority: "medium", bestSupplierCode: "SUP-002" },
      { itemCode: "Item-MAT-6", name: "Processed Pepper", unit: "kg", inStock: 240, avgDailySales: 10, daysOfCover: 24, suggestedQty: 120, priority: "low", bestSupplierCode: "SUP-001" },
    ],
    priceComparison: [
      {
        itemCode: "Item-MAT-4", name: "Ajvar BOM", unit: "kg", savingPct: 14.3,
        offers: [
          { supplierCode: "SUP-001", supplierName: "Agro Pelagonija DOO", medianPrice: 300, lastPrice: 295, lastDate: fmt(to), receipts: 9 },
          { supplierCode: "SUP-004", supplierName: "Balkan Foods Import", medianPrice: 350, lastPrice: 360, lastDate: fmt(from), receipts: 4 },
        ],
      },
      {
        itemCode: "Item-MAT-8", name: "Sunflower Oil", unit: "l", savingPct: 8.1,
        offers: [
          { supplierCode: "SUP-002", supplierName: "Oleum Trade DOOEL", medianPrice: 79, lastPrice: 80, lastDate: fmt(to), receipts: 12 },
          { supplierCode: "SUP-004", supplierName: "Balkan Foods Import", medianPrice: 86, lastPrice: 84, lastDate: fmt(from), receipts: 3 },
        ],
      },
    ],
    suppliers: [
      { code: "SUP-001", name: "Agro Pelagonija DOO", city: "Prilep", priceScore: 91, deliveryScore: 84, reliabilityScore: 96, overallScore: 91, avgLeadTimeDays: 3, onTimeRate: 0.96, itemsSupplied: ["Item-MAT-4", "Item-MAT-6"] },
      { code: "SUP-002", name: "Oleum Trade DOOEL", city: "Kumanovo", priceScore: 78, deliveryScore: 92, reliabilityScore: 88, overallScore: 85, avgLeadTimeDays: 2, onTimeRate: 0.89, itemsSupplied: ["Item-MAT-8"] },
      { code: "SUP-003", name: "Staklo Pak DOO", city: "Skopje", priceScore: 86, deliveryScore: 75, reliabilityScore: 90, overallScore: 84, avgLeadTimeDays: 5, onTimeRate: 0.91, itemsSupplied: ["Item-MAT-12"] },
      { code: "SUP-004", name: "Balkan Foods Import", city: "Tetovo", priceScore: 85, deliveryScore: 61, reliabilityScore: 70, overallScore: 73, avgLeadTimeDays: 7, onTimeRate: 0.72, itemsSupplied: ["Item-MAT-4", "Item-MAT-8"] },
    ],
  };
}
