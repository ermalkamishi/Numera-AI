// FlowOps × Numera website contract (docs/flowops-contract.pdf, Dec 5 2026).
// Field names match the n8n webhooks exactly: forms are sent back in the shape they came in.
// Safe to import from client components.

export type DocType = "quotation" | "sales_order" | "purchase_order";
export type PartyKind = "customer" | "supplier";
export type PriceSource = "document" | "numera_price_list" | "numera_purchase_price" | "last_supplier_invoice" | "manual" | null;

export const DOC_TYPES: Record<DocType, { label: string; noun: string; partyKind: PartyKind }> = {
  quotation: { label: "Sales quotation", noun: "quotation", partyKind: "customer" },
  sales_order: { label: "Sales order (inbound)", noun: "sales order", partyKind: "customer" },
  purchase_order: { label: "Purchase order (outbound)", noun: "purchase order", partyKind: "supplier" },
};
export const isDocType = (v: unknown): v is DocType => typeof v === "string" && v in DOC_TYPES;
export const isPurchase = (t: DocType) => t === "purchase_order";

export interface FormParty {
  kind?: PartyKind;
  id: string | null;
  name?: string | null;
  nameOnDocument?: string | null;
  taxNumberOnDocument?: string | null;
  matched?: boolean;
}

export interface FormLine {
  lineNo: number;
  itemCode: string | null;
  itemId?: string | null;
  itemName?: string | null;
  descriptionOnDocument?: string | null;
  matched?: boolean;
  quantity: number | null;
  unit?: string | null;
  allowedUnits?: string[];
  unitPrice: number | null;
  priceSource?: PriceSource;
  priceOnDocument?: number | null;
  overridePrice?: boolean;
  /** The Numera price-list price, kept once the user edits a sales price (to tell a real change from a revert). */
  listPrice?: number | null;
  /** The product's VAT before the user changed it (to tell a real change from a revert). */
  listTaxRate?: number | null;
  /** Sales VAT differs from the product's VAT (sent to Numera only then). */
  overrideTax?: boolean;
  taxRate: number | null;
  amountExclTax?: number | null;
}

export interface FlowOpsForm {
  docType: DocType;
  docTypeLabel?: string;
  party: FormParty;
  documentNumberOnDocument?: string | null;
  documentDate: string | null;
  validUntil?: string | null;
  requestedDeliveryDate?: string | null;
  currency: string;
  pricesIncludeTax?: boolean;
  comment?: string | null;
  lines: FormLine[];
  totals?: { exclTax: number; tax: number; inclTax: number; estimate?: boolean };
  totalOnDocument?: number | null;
}

export interface Issue {
  severity: "error" | "warning";
  code: string;
  field: "party" | "line" | "document" | "lines" | "totals" | string;
  lineNo: number | null;
  column: string | null;
  message: string;
}

export interface CheaperOption {
  lineNo: number;
  itemCode: string;
  itemId?: string;
  itemName: string;
  quantity: number;
  unit: string;
  taxRate?: number;
  currentSupplier: { id: string; name: string; priceMkd: number; basis: string };
  cheaperSupplier: { id: string; name: string; priceMkd: number; lastInvoice?: string; lastInvoiceDate?: string };
  savingPerUnitMkd: number;
  savingPct: number;
  totalSavingMkd: number;
  message: string;
}

/** A product on this form that was already ordered from a cheaper supplier (kept by n8n on the saved form). */
export interface OrderedFromCheaper {
  lineNo: number;
  itemCode: string;
  itemName?: string;
  quantity?: number;
  unit?: string;
  supplier: { id: string; name: string };
  priceMkd?: number;
  removedFromForm?: boolean;
  numeraNumber?: string | null;
  numeraId?: string | null;
  orderedAt?: string;
}

export interface PurchaseOrderSuggestion {
  supplier: { id: string; name: string };
  totalSavingMkd: number;
  summary: string;
  form: FlowOpsForm;
}

/** POST /flowops/intake and POST /flowops/emails/fill */
export interface IntakeResponse {
  formId: number | string | null;
  ok: boolean;
  docType: DocType;
  docTypeLabel?: string;
  source?: string;
  form: FlowOpsForm;
  problems?: string[];
  warnings?: string[];
  issues?: Issue[] | null;
  cheaperOptions?: CheaperOption[];
  purchaseOrderSuggestions?: PurchaseOrderSuggestion[];
  orderedFromCheaper?: OrderedFromCheaper[];
  error?: string;
}

/** POST /flowops/submit */
export interface SubmitResponse {
  ok: boolean;
  formId?: number | string | null;
  docType?: DocType;
  message?: string;
  numera?: {
    id: string;
    number: string;
    status: string;
    party: string;
    currency: string;
    totals: { amountExclTax: number; amountInclTax: number };
    lines?: { item: string; code: string; quantity: number; unit: string; unitPrice: number; taxRate: number; amountInclTax: number }[];
  };
  error?: { status?: number; code?: string; reason?: string; details?: string[] } | string;
  problems?: string[];
  issues?: Issue[] | null;
}

/** GET /flowops/forms */
export interface SavedForm {
  formId: number | string;
  status: "pending" | "submitted" | "failed" | "dismissed" | string;
  docType: DocType;
  partyName: string | null;
  source: string;
  hasCheaperOption: boolean;
  createdAt: string;
  updatedAt?: string;
  numeraNumber: string | null;
  numeraId?: string | null;
  result: IntakeResponse;
  submitResult: SubmitResponse | null;
}

/** GET /flowops/emails */
export interface InboxEmail {
  messageId: string;
  from: string;
  fromAddress: string;
  subject: string;
  snippet: string;
  attachmentName: string | null;
  receivedAt: string;
  status: "new" | "used" | string;
  usedFor: number | string | null;
}

/** GET /flowops/lookups */
export interface Lookups {
  customers: { id: string; code: string | null; name: string; taxNumber: string | null; currency: string | null }[];
  suppliers: { id: string; code: string | null; name: string; taxNumber: string | null; currency: string | null }[];
  items: {
    id: string;
    code: string;
    name: string;
    taxRate: number | null;
    salesUnits: string[];
    purchaseUnits: string[];
    salesPrice: number | null;
    purchasePrice: number | null;
  }[];
  docTypes: { value: DocType; label: string }[];
}

/** File types the intake webhook reads. */
export const INTAKE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls,.csv,.txt,.eml,.mp3,.m4a,.wav,.ogg,.webm";
export const isAcceptedFile = (name: string) => /\.(pdf|jpe?g|png|webp|xlsx|xls|csv|txt|eml|mp3|m4a|wav|ogg|webm)$/i.test(name);
