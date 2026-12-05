// Shared data contracts between the website, the Next.js backend (app/api)
// and the n8n workflows. Keep docs/n8n-contract.md in sync with this file.

export type Currency = "MKD" | "EUR";

export interface InvoiceLine {
  itemCode: string; // Numera item code, e.g. "FR-100003"
  description: string;
  quantity: number;
  unit: string; // pc, kg, l...
  unitPrice: number; // net, in invoice currency
  vatRate: number; // percent: 18, 10, 5, 0
}

export interface DraftInvoice {
  customer: {
    id?: string; // Numera customer id (preferred — some customers have no code)
    code: string; // Numera customer code, e.g. "COM-015" ("" when the customer has none)
    name: string;
    taxId?: string;
    city?: string;
  };
  invoiceDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  currency: Currency;
  lines: InvoiceLine[];
  notes?: string;
  confidence: number; // 0..1, how sure the AI is about the extraction
  source: "pdf" | "voice" | "text" | "spreadsheet" | "email" | "manual";
  warnings?: string[]; // e.g. "Customer matched by name only"
}

export interface TopSeller {
  itemCode: string;
  name: string;
  unit: string;
  quantitySold: number;
  revenue: number; // MKD
  changePct: number; // vs previous month
}

export interface RestockSuggestion {
  itemCode: string;
  name: string;
  unit: string;
  inStock: number;
  avgDailySales: number;
  daysOfCover: number;
  suggestedQty: number;
  priority: "high" | "medium" | "low";
  bestSupplierCode: string;
  stockEstimated?: boolean; // true: stock = received − sold (no stock levels in the API)
}

export interface SupplierScore {
  code: string;
  name: string;
  city: string;
  priceScore: number; // 0..100 (higher = cheaper)
  deliveryScore: number; // 0..100 (higher = faster)
  reliabilityScore: number; // 0..100 (on-time & complete deliveries)
  overallScore: number; // weighted
  avgLeadTimeDays: number | null; // null when no purchase order history
  onTimeRate: number | null; // 0..1, null when no purchase order history
  receipts?: number; // goods receipts in the analysed history
  itemsSupplied: string[]; // item codes
}

export interface SupplierOffer {
  supplierCode: string;
  supplierName: string;
  medianPrice: number; // MKD per unit, median of goods receipts (robust to one-off outliers)
  lastPrice: number;
  lastDate: string;
  receipts: number;
}

export interface PriceComparison {
  itemCode: string;
  name: string;
  unit: string;
  offers: SupplierOffer[]; // cheapest first
  savingPct: number; // cheapest vs most expensive median price
}

export type StockPeriod = "last_month" | "3m" | "12m";

export interface StockRecommendations {
  period: { from: string; to: string; key?: StockPeriod };
  summary: string; // short AI-written explanation
  topSellers: TopSeller[];
  restock: RestockSuggestion[];
  suppliers: SupplierScore[];
  priceComparison?: PriceComparison[]; // products bought from 2+ suppliers
}

export interface ApiMeta {
  mode: "live" | "mock"; // whether real Numera / n8n was used
  note?: string;
  pricesLocked?: boolean; // prices & VAT come from Numera and can't be edited (no price-override scope)
}
