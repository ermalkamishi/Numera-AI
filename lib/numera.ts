// Server-side client for the Numera Public API (spec: docs/numera-openapi.json).
// The bearer token is read from .env.local and never reaches the browser
// ("server-only" makes importing this from a client component a build error).
import "server-only";
import type { DraftInvoice } from "./types";

const BASE_URL = process.env.NUMERA_API_URL?.replace(/\/+$/, "");
const TOKEN = process.env.NUMERA_API_TOKEN;

export const NUMERA_ENDPOINTS = {
  me: "/me",
  items: "/items",
  customers: "/customers",
  suppliers: "/suppliers",
  salesInvoices: "/sales/invoices",
  salesQuotations: "/sales/quotations",
  purchaseOrders: "/purchases/orders",
  goodsReceipts: "/purchases/receipts",
  supplierInvoices: "/purchases/invoices",
} as const;

/** Numera's list endpoints allow at most 100 records per page. */
const PAGE_SIZE = 100;

export function isNumeraConfigured() {
  return Boolean(BASE_URL && TOKEN);
}

export class NumeraError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

interface NumeraErrorBody {
  code?: string;
  message?: string;
  errors?: { path?: string; message?: string }[];
}

export async function numeraFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!isNumeraConfigured()) {
    throw new NumeraError("Numera API is not configured (NUMERA_API_URL / NUMERA_API_TOKEN).", 503);
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
      Authorization: `Bearer ${TOKEN}`,
    },
    cache: "no-store",
  });
  if (!res.ok) {
    // Numera's error bodies hold a code, a message and per-field errors; none contain the key.
    const body = (await res.json().catch(() => ({}))) as NumeraErrorBody;
    const details = body.errors
      ?.map((e) => [e.path, e.message].filter(Boolean).join(": "))
      .filter(Boolean)
      .join("; ");
    const message = [body.message ?? `Numera API responded ${res.status}`, details].filter(Boolean).join(" — ");
    throw new NumeraError(message, res.status, body.code);
  }
  return (await res.json()) as T;
}

/** Reads every page of a list endpoint (records are wrapped in `data`, totals in `meta`). */
export async function numeraList<T>(path: string, params: Record<string, string> = {}, maxRecords = 500): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; offset < maxRecords; offset += PAGE_SIZE) {
    const qs = new URLSearchParams({ ...params, limit: String(PAGE_SIZE), offset: String(offset) });
    const page = await numeraFetch<{ data: T[]; meta?: { total?: number } }>(`${path}?${qs}`);
    out.push(...page.data);
    if (page.data.length < PAGE_SIZE || out.length >= (page.meta?.total ?? 0)) break;
  }
  return out;
}

export interface NumeraItem {
  id: string;
  code: string | null;
  name: string;
  sellable: boolean;
  stocked: boolean;
  status: string;
  defaultSalesUnit: string;
  taxRate: number | null;
  prices: { wholesale: number | null; retail: number | null; purchase: number | null };
}

export interface NumeraCustomer {
  id: string;
  code: string | null;
  name: string;
  status: string;
  taxNumber?: string | null;
  billingAddress?: { city?: string } | null;
}

let scopesCache: { at: number; scopes: string[] } | null = null;

/** The API key's scopes (from GET /me), cached for 10 minutes. */
export async function getScopes(): Promise<string[]> {
  if (scopesCache && Date.now() - scopesCache.at < 600_000) return scopesCache.scopes;
  const me = await numeraFetch<{ data: { scopes: string[] } }>(NUMERA_ENDPOINTS.me);
  scopesCache = { at: Date.now(), scopes: me.data.scopes };
  return me.data.scopes;
}

export const canOverridePrices = async () => (await getScopes()).some((s) => s.includes("price-override"));

export const listItems = () => numeraList<NumeraItem>(NUMERA_ENDPOINTS.items);
export const listCustomers = () => numeraList<NumeraCustomer>(NUMERA_ENDPOINTS.customers);

/**
 * Creates a sales invoice in Numera as a DRAFT (close is never set, so nothing is posted to the books;
 * the user confirms it in Numera, or via POST /sales/invoices/{id}/close).
 *
 * A price or VAT rate different from Numera's own needs the `price-override` scope. Without it we let
 * Numera price the lines (agreement, price list, item price) and report `repriced: true`; if the scope
 * check is wrong and Numera answers 403 MISSING_SCOPE, we retry the same way.
 */
export const createDraftInvoice = (draft: DraftInvoice) => createDraftDocument("invoice", draft);

/** Creates a sales quotation in Numera as a DRAFT; `draft.dueDate` is the offer's "valid until" date. */
export const createDraftQuotation = (draft: DraftInvoice) => createDraftDocument("quotation", draft);

async function createDraftDocument(kind: "invoice" | "quotation", draft: DraftInvoice) {
  const customer = draft.customer.id ? { id: draft.customer.id } : { code: draft.customer.code };
  const body = (withPrices: boolean) =>
    JSON.stringify({
      customer,
      documentDate: draft.invoiceDate,
      ...(kind === "quotation" ? { validUntil: draft.dueDate } : { dueDate: draft.dueDate }),
      currency: draft.currency,
      pricesIncludeTax: false,
      comment: draft.notes,
      close: false,
      lines: draft.lines.map((l) => ({
        item: { code: l.itemCode },
        quantity: l.quantity,
        unit: l.unit || undefined,
        description: l.description,
        ...(withPrices ? { unitPrice: l.unitPrice, taxRate: l.vatRate } : {}),
      })),
    });
  type Created = { data: { id: string; number: string | null; status: string; totals?: unknown } };
  const create = (withPrices: boolean) =>
    numeraFetch<Created>(kind === "quotation" ? NUMERA_ENDPOINTS.salesQuotations : NUMERA_ENDPOINTS.salesInvoices, {
      method: "POST",
      body: body(withPrices),
    });

  if (!(await canOverridePrices())) {
    return { ...(await create(false)).data, repriced: true };
  }
  try {
    return { ...(await create(true)).data, repriced: false };
  } catch (err) {
    if (err instanceof NumeraError && err.status === 403 && err.code === "MISSING_SCOPE") {
      return { ...(await create(false)).data, repriced: true };
    }
    throw err;
  }
}
