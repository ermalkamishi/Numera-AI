// Demo stand-in for the FlowOps n8n webhooks, used while FLOWOPS_BASE_URL is not set.
// Answers in exactly the contract's shapes, from the local Numera snapshot: text and sheets are
// matched without AI, forms/emails live in memory, and submit never contacts Numera.
import "server-only";
import { readSheet } from "read-excel-file/node";
import { loadSnapshot, type Doc } from "@/lib/stockAnalysis";
import { mockCustomers, mockItems } from "@/lib/mock";
import { draftFromRows, draftFromText, loadMaster, parseCsv } from "@/lib/quoteParse";
import type { DraftInvoice } from "@/lib/types";
import { withTotals } from "./formLogic";
import {
  DOC_TYPES,
  isDocType,
  isPurchase,
  type CheaperOption,
  type DocType,
  type FlowOpsForm,
  type FormLine,
  type InboxEmail,
  type IntakeResponse,
  type Issue,
  type Lookups,
  type PurchaseOrderSuggestion,
  type SavedForm,
  type SubmitResponse,
} from "./types";

const today = () => new Date().toISOString().slice(0, 10);
const isoIn = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const bad = (error: string) => Response.json({ ok: false, error }, { status: 400 });

// ---------------- In-memory store (survives hot reloads in dev) ----------------

interface Store {
  nextFormId: number;
  nextNumber: number;
  forms: SavedForm[];
  emails: (InboxEmail & { body: string })[];
}
const g = globalThis as unknown as { __flowopsDemo?: Store };
const store: Store = (g.__flowopsDemo ??= { nextFormId: 1, nextNumber: 1, forms: [], emails: sampleEmails() });

function sampleEmails(): Store["emails"] {
  const at = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  return [
    {
      messageId: "demo-email-1",
      from: "Nabavka <nabavka@triglav.mk>",
      fromAddress: "nabavka@triglav.mk",
      subject: "Нарачка TRG-2026-077",
      snippet: "Почитувани, ве молиме испратете ни: 30 kg mango, 20 kg kiwi, 15 kg pineapple…",
      attachmentName: null,
      receivedAt: at(2),
      status: "new",
      usedFor: null,
      body: "Почитувани,\n\nве молиме испратете ни: 30 kg mango, 20 kg kiwi, 15 kg pineapple.\nИспорака до петок.\n\nПоздрав,\nТРИГЛАВ ОСИГУРУВАЊЕ АД Скопје",
    },
    {
      messageId: "demo-email-2",
      from: "Blerje <blerje@partnerco.mk>",
      fromAddress: "blerje@partnerco.mk",
      subject: "Kërkesë për ofertë",
      snippet: "Përshëndetje, ju lutem na dërgoni ofertë për 20 kg mango dhe 10 kg passion fruit…",
      attachmentName: null,
      receivedAt: at(5),
      status: "new",
      usedFor: null,
      body: "Përshëndetje,\n\nju lutem na dërgoni ofertë për 20 kg mango dhe 10 kg passion fruit. Oferta e vlefshme 30 ditë.\n\nPartner & Co",
    },
    {
      messageId: "demo-email-3",
      from: "Nova Firma <office@novafirma.mk>",
      fromAddress: "office@novafirma.mk",
      subject: "Order for next week",
      snippet: "Hello, we would like 12 kg mango and 5 kg bananas delivered next week…",
      attachmentName: null,
      receivedAt: at(26),
      status: "new",
      usedFor: null,
      body: "Hello,\n\nwe would like 12 kg mango and 5 kg bananas delivered next week.\n\nNova Firma DOOEL Tetovo\nTax no. 4028012345678",
    },
  ];
}

// ---------------- Lookups ----------------

async function lookups(): Promise<Lookups> {
  const snap = await loadSnapshot();
  const docTypes = (Object.keys(DOC_TYPES) as DocType[]).map((value) => ({ value, label: DOC_TYPES[value].label }));
  if (!snap) {
    const parties = mockCustomers.map((c) => ({ id: c.code, code: c.code, name: c.name, taxNumber: c.taxId, currency: "MKD" }));
    const items = mockItems.map((i) => ({ id: i.code, code: i.code, name: i.name, taxRate: 18, salesUnits: [i.unit], purchaseUnits: [i.unit], salesPrice: i.price, purchasePrice: Math.round(i.price * 0.7) }));
    return { customers: parties, suppliers: parties, items, docTypes };
  }
  const history = priceHistory(snap.docs.goodsReceipts ?? {});
  return {
    customers: (snap.customers ?? [])
      .filter((c) => c.status === "ACTIVE")
      .map((c) => ({ id: c.id, code: c.code, name: c.name.trim(), taxNumber: c.taxNumber ?? null, currency: "MKD" })),
    suppliers: snap.suppliers.map((s) => ({ id: s.id, code: s.code, name: s.name.trim(), taxNumber: null, currency: "MKD" })),
    items: snap.items
      .filter((i) => i.status === "ACTIVE" && i.code)
      .map((i) => ({
        id: i.id,
        code: i.code!,
        name: i.name,
        taxRate: i.taxRate,
        salesUnits: [i.defaultSalesUnit || i.baseUnit],
        purchaseUnits: [i.baseUnit],
        salesPrice: i.prices.wholesale ?? i.prices.retail,
        purchasePrice: i.prices.purchase || latest(history.get(i.code!))?.price || null,
      })),
    docTypes,
  };
}

// ---------------- Supplier price history (goods receipts stand in for supplier invoices) ----------------

type PricePoint = { supplierId: string; supplierName: string; price: number; date: string; number: string };

function priceHistory(receipts: Record<string, Doc>) {
  const since = isoIn(-183);
  const all = Object.values(receipts);
  const recent = all.filter((r) => r.documentDate >= since);
  const byItem = new Map<string, PricePoint[]>();
  for (const r of recent.length ? recent : all) {
    if (!r.supplier) continue;
    for (const l of r.lines) {
      const code = l.item?.code;
      const price = l.unitPrice ?? (l.quantity ? l.amountExclTax / l.quantity : 0);
      if (!code || !(price > 0)) continue;
      const list = byItem.get(code) ?? [];
      list.push({ supplierId: r.supplier.id, supplierName: r.supplier.name.trim(), price, date: r.documentDate, number: r.number ?? "" });
      byItem.set(code, list);
    }
  }
  return byItem;
}
const latest = (points?: PricePoint[]) => points?.reduce<PricePoint | undefined>((a, b) => (!a || b.date > a.date ? b : a), undefined);

async function cheaperOptions(form: FlowOpsForm): Promise<{ options: CheaperOption[]; suggestions: PurchaseOrderSuggestion[] }> {
  const snap = await loadSnapshot();
  if (!snap) return { options: [], suggestions: [] };
  const history = priceHistory(snap.docs.goodsReceipts ?? {});
  const options: CheaperOption[] = [];
  for (const line of form.lines) {
    if (!line.itemCode || !line.quantity) continue;
    const points = history.get(line.itemCode) ?? [];
    // latest price per supplier
    const perSupplier = new Map<string, PricePoint>();
    for (const p of points) if ((perSupplier.get(p.supplierId)?.date ?? "") <= p.date) perSupplier.set(p.supplierId, p);
    let current: { id: string; name: string; priceMkd: number; basis: string } | undefined;
    if (isPurchase(form.docType) && form.party.id && line.unitPrice) {
      current = { id: form.party.id, name: form.party.name ?? "", priceMkd: line.unitPrice, basis: "price on this order" };
    } else {
      const last = latest(points);
      if (last) current = { id: last.supplierId, name: last.supplierName, priceMkd: last.price, basis: "supplier you bought it from most recently" };
    }
    if (!current) continue;
    const best = [...perSupplier.values()].filter((p) => p.supplierId !== current.id).sort((a, b) => a.price - b.price)[0];
    if (!best || best.price >= current.priceMkd) continue;
    const perUnit = Math.round((current.priceMkd - best.price) * 100) / 100;
    const total = Math.round(perUnit * line.quantity);
    options.push({
      lineNo: line.lineNo,
      itemCode: line.itemCode,
      itemId: line.itemId ?? undefined,
      itemName: line.itemName ?? line.itemCode,
      quantity: line.quantity,
      unit: line.unit ?? "",
      taxRate: line.taxRate ?? undefined,
      currentSupplier: current,
      cheaperSupplier: { id: best.supplierId, name: best.supplierName, priceMkd: best.price, lastInvoice: best.number, lastInvoiceDate: best.date },
      savingPerUnitMkd: perUnit,
      savingPct: Math.round((perUnit / current.priceMkd) * 10000) / 100,
      totalSavingMkd: total,
      message: `${line.itemName}: ${best.supplierName} sells it for ${best.price} MKD/${line.unit} vs ${current.priceMkd} MKD at ${current.name} (save ${total} MKD on ${line.quantity} ${line.unit}).`,
    });
  }

  const groups = new Map<string, CheaperOption[]>();
  for (const o of options) groups.set(o.cheaperSupplier.id, [...(groups.get(o.cheaperSupplier.id) ?? []), o]);
  const suggestions = [...groups.values()].map((group): PurchaseOrderSuggestion => {
    const s = group[0].cheaperSupplier;
    const saving = group.reduce((t, o) => t + o.totalSavingMkd, 0);
    const lines: FormLine[] = group.map((o, i) => ({
      lineNo: i + 1,
      itemCode: o.itemCode,
      itemId: o.itemId ?? null,
      itemName: o.itemName,
      descriptionOnDocument: "",
      matched: true,
      quantity: o.quantity,
      unit: o.unit,
      allowedUnits: [o.unit],
      unitPrice: s.priceMkd,
      priceSource: "last_supplier_invoice",
      priceOnDocument: null,
      overridePrice: false,
      taxRate: o.taxRate ?? 18,
      amountExclTax: 0,
    }));
    const names = group.map((o) => o.itemName).join(", ");
    return {
      supplier: { id: s.id, name: s.name },
      totalSavingMkd: saving,
      summary: `Order ${group.map((o) => `${o.quantity} ${o.unit} ${o.itemName}`).join(", ")} from ${s.name} and save about ${saving} MKD.`,
      form: withTotals({
        docType: "purchase_order",
        docTypeLabel: DOC_TYPES.purchase_order.label,
        party: { kind: "supplier", id: s.id, name: s.name, nameOnDocument: s.name, matched: true },
        documentNumberOnDocument: "",
        documentDate: today(),
        validUntil: null,
        requestedDeliveryDate: null,
        currency: "MKD",
        pricesIncludeTax: false,
        comment: `Prepared by FlowOps: cheaper supplier for ${names} (was ${group[0].currentSupplier.name}).`,
        lines,
        totalOnDocument: null,
      }),
    };
  });
  return { options, suggestions };
}

// ---------------- Intake ----------------

interface IntakeInput {
  docType: DocType;
  text: string;
  file: File | null;
  source: string; // label shown on the form
}

const SPREADSHEET = /\.(xlsx|xls|csv)$/i;
const PLAIN = /\.(txt|eml)$/i;

async function intake(input: IntakeInput): Promise<IntakeResponse> {
  const { docType, file } = input;
  let text = input.text;
  let draft: DraftInvoice;
  let raw = text;
  const warnings: string[] = [];

  if (file && SPREADSHEET.test(file.name)) {
    const buf = Buffer.from(await file.arrayBuffer());
    const rows = /\.csv$/i.test(file.name) ? parseCsv(buf.toString("utf8")) : ((await readSheet(buf)) as unknown[][]);
    raw = rows.flat().join(" ");
    draft = await draftFromRows(rows, file.name);
  } else {
    if (file && PLAIN.test(file.name)) text = `${await file.text()}\n${text}`.trim();
    raw = text;
    if (text) draft = await draftFromText(text, "text");
    else {
      draft = await sampleDraft();
      warnings.push(
        `Demo mode: FlowOps isn't connected, so ${file?.name ?? "this file"} can't be read with AI yet. This sample uses real Numera items — set FLOWOPS_BASE_URL to read the real file.`,
      );
    }
  }

  const look = await lookups();
  const purchase = isPurchase(docType);
  const parties = purchase ? look.suppliers : look.customers;
  const noParty = draft.warnings?.some((w) => w.startsWith("No customer recognised"));
  const party =
    (!noParty ? parties.find((p) => p.id === draft.customer.id || norm(p.name) === norm(draft.customer.name)) : undefined) ??
    parties.find((p) => p.name.length > 3 && norm(raw).includes(norm(p.name)));
  const partyOnDoc = party?.name ?? guessCompany(raw);

  const issues: Issue[] = [];
  const kind = purchase ? "supplier" : "customer";
  if (!party) {
    issues.push({
      severity: "error",
      code: purchase ? "SUPPLIER_NOT_FOUND" : "CUSTOMER_NOT_FOUND",
      field: "party",
      lineNo: null,
      column: "party",
      message: partyOnDoc
        ? `${purchase ? "Supplier" : "Customer"} "${partyOnDoc}" is not in Numera. Pick one from the list or add the ${kind} in Numera first.`
        : `No ${kind} was found in the document. Pick one from the list.`,
    });
  }

  const lines: FormLine[] = draft.lines.map((l, i) => {
    const item = look.items.find((it) => it.code === l.itemCode);
    const listPrice = purchase ? item?.purchasePrice : item?.salesPrice;
    const docPrice = l.unitPrice && l.unitPrice !== listPrice ? l.unitPrice : null;
    const units = (purchase ? item?.purchaseUnits : item?.salesUnits) ?? [l.unit];
    if (!purchase && docPrice && listPrice) {
      const msg = `Line ${i + 1} (${l.description}): the customer wrote ${docPrice} but your Numera price is ${listPrice}. Numera will use its own price unless you override it.`;
      warnings.push(msg);
      issues.push({ severity: "warning", code: "PRICE_DIFFERS", field: "line", lineNo: i + 1, column: "unitPrice", message: msg });
    }
    return {
      lineNo: i + 1,
      itemCode: l.itemCode,
      itemId: item?.id ?? null,
      itemName: item?.name ?? l.description,
      descriptionOnDocument: l.description,
      matched: true,
      quantity: l.quantity,
      unit: l.unit,
      allowedUnits: units,
      unitPrice: purchase ? (docPrice ?? listPrice ?? null) : (listPrice ?? l.unitPrice),
      priceSource: purchase && docPrice ? "document" : listPrice != null ? (purchase ? "numera_purchase_price" : "numera_price_list") : "document",
      priceOnDocument: docPrice,
      overridePrice: false,
      taxRate: item?.taxRate ?? l.vatRate,
      amountExclTax: 0,
    };
  });

  // products the sheet named that aren't in Numera come back as unmatched lines
  for (const w of draft.warnings ?? []) {
    const m = w.match(/^“(.+)” is not an item in Numera/);
    if (!m) {
      if (!w.startsWith("No customer recognised") && !w.startsWith("No products were recognised")) warnings.push(w);
      continue;
    }
    const lineNo = lines.length + 1;
    lines.push({ lineNo, itemCode: null, itemId: null, itemName: null, descriptionOnDocument: m[1], matched: false, quantity: 1, unit: null, allowedUnits: [], unitPrice: null, priceSource: null, priceOnDocument: null, overridePrice: false, taxRate: null, amountExclTax: 0 });
    issues.push({ severity: "error", code: "PRODUCT_NOT_FOUND", field: "line", lineNo, column: "itemCode", message: `Line ${lineNo}: "${m[1]}" is not a product in Numera. Pick one from the list.` });
  }
  if (!lines.length) issues.push({ severity: "error", code: "NO_LINES", field: "lines", lineNo: null, column: null, message: "No products were found. Add the lines by hand." });

  const form = withTotals({
    docType,
    docTypeLabel: DOC_TYPES[docType].label,
    party: { kind, id: party?.id ?? null, name: party?.name ?? null, nameOnDocument: partyOnDoc ?? null, taxNumberOnDocument: raw.match(/\b(?:MK)?(\d{13})\b/)?.[1] ?? null, matched: Boolean(party) },
    documentNumberOnDocument: raw.match(/\b([A-Z]{2,5}-\d{4}-\d{2,5})\b/)?.[1] ?? "",
    documentDate: today(),
    validUntil: docType === "quotation" ? draft.dueDate : null,
    requestedDeliveryDate: docType === "quotation" ? null : isoIn(7),
    currency: "MKD",
    pricesIncludeTax: false,
    comment: `Prepared by FlowOps (demo) from ${input.source}.`,
    lines,
    totalOnDocument: null,
  });
  const { options, suggestions } = await cheaperOptions(form);
  const problems = issues.filter((i) => i.severity === "error").map((i) => i.message);

  const formId = store.nextFormId++;
  const result: IntakeResponse = {
    formId,
    ok: problems.length === 0,
    docType,
    docTypeLabel: DOC_TYPES[docType].label,
    source: input.source,
    form,
    problems,
    warnings,
    issues,
    cheaperOptions: options,
    purchaseOrderSuggestions: suggestions,
  };
  const now = new Date().toISOString();
  store.forms.unshift({ formId, status: "pending", docType, partyName: party?.name ?? partyOnDoc ?? null, source: input.source, hasCheaperOption: options.length > 0, createdAt: now, updatedAt: now, numeraNumber: null, numeraId: null, result, submitResult: null });
  await new Promise((r) => setTimeout(r, 1500)); // feel of the AI step
  return result;
}

/** A plausible company name from the document's signature ("… DOOEL Tetovo", "… Ltd"). */
function guessCompany(text: string) {
  return text.match(/([\p{Lu}][\p{L}&.]*(?:\s+[\p{L}&.]+){0,3}\s+(?:DOOEL|DOO|AD|Ltd|LLC|Sh\.?p\.?k)\b(?:\s+[\p{Lu}][\p{L}]+)?)/u)?.[1] ?? null;
}

async function sampleDraft(): Promise<DraftInvoice> {
  const master = await loadMaster();
  const picks = master.items.filter((i) => i.price > 0).slice(0, 3);
  const c = master.customers[0];
  return {
    customer: { id: c?.id, code: c?.code ?? "", name: c?.name ?? "" },
    invoiceDate: today(),
    dueDate: isoIn(15),
    currency: "MKD",
    lines: picks.map((i, n) => ({ itemCode: i.code, description: i.name, quantity: [12, 20, 6][n], unit: i.unit, unitPrice: i.price, vatRate: i.vatRate })),
    confidence: 0.5,
    source: "pdf",
    warnings: [],
  };
}

// ---------------- Submit (never reaches Numera in demo mode) ----------------

function submit(body: { formId?: number | string | null; form?: FlowOpsForm }): Response {
  const form = body.form;
  if (!form || !isDocType(form.docType)) return Response.json({ ok: false, message: "Fix these before submitting.", problems: ["The form is missing or has no valid docType."] }, { status: 400 });
  const purchase = isPurchase(form.docType);
  const problems: string[] = [];
  if (!form.party?.id) problems.push(`Pick a ${purchase ? "supplier" : "customer"}.`);
  if (!form.lines?.length) problems.push("Add at least one product.");
  form.lines?.forEach((l, i) => {
    if (!l.itemCode && !l.itemId) problems.push(`Line ${i + 1}: pick a product.`);
    if (!l.quantity || l.quantity <= 0) problems.push(`Line ${i + 1}: enter a quantity.`);
  });
  if (problems.length) return Response.json({ ok: false, message: "Fix these before submitting.", problems }, { status: 400 });

  const priced = withTotals(form);
  const number = `DEMO-${String(store.nextNumber++).padStart(4, "0")}`;
  const noun = DOC_TYPES[form.docType].noun;
  const party = form.party.name ?? form.party.id ?? "";
  const result: SubmitResponse = {
    ok: true,
    formId: body.formId ?? null,
    docType: form.docType,
    message: `Demo mode: draft ${noun} ${number} prepared for ${party}. FlowOps isn't connected, so nothing was sent to Numera.`,
    numera: {
      id: `demo-${number}`,
      number,
      status: "DRAFT",
      party,
      currency: form.currency || "MKD",
      totals: { amountExclTax: priced.totals!.exclTax, amountInclTax: priced.totals!.inclTax },
      lines: priced.lines.map((l) => ({
        item: l.itemName ?? l.itemCode ?? "",
        code: l.itemCode ?? "",
        quantity: l.quantity ?? 0,
        unit: l.unit ?? "",
        unitPrice: l.unitPrice ?? 0,
        taxRate: l.taxRate ?? 0,
        amountInclTax: Math.round((l.amountExclTax ?? 0) * (1 + (l.taxRate ?? 0) / 100) * 100) / 100,
      })),
    },
  };
  const saved = store.forms.find((f) => String(f.formId) === String(body.formId));
  if (saved) Object.assign(saved, { status: "submitted", numeraNumber: number, numeraId: result.numera!.id, submitResult: result, updatedAt: new Date().toISOString() });
  return Response.json(result);
}

// ---------------- Router ----------------

export async function handleDemo(route: string, req: Request): Promise<Response> {
  const url = new URL(req.url);
  switch (route) {
    case "lookups":
      return Response.json(await lookups());

    case "forms": {
      const status = url.searchParams.get("status");
      const id = url.searchParams.get("id");
      const limit = Number(url.searchParams.get("limit")) || 50;
      const forms = store.forms.filter((f) => (!status || f.status === status) && (!id || String(f.formId) === id)).slice(0, limit);
      return Response.json({ forms, count: forms.length });
    }

    case "forms/dismiss": {
      const { formId } = (await req.json().catch(() => ({}))) as { formId?: number | string };
      const f = store.forms.find((x) => String(x.formId) === String(formId));
      if (!f) return bad("Unknown formId.");
      f.status = "dismissed";
      f.updatedAt = new Date().toISOString();
      return Response.json({ ok: true, formId: f.formId, status: "dismissed" });
    }

    case "emails": {
      const status = url.searchParams.get("status");
      const emails = store.emails.filter((e) => !status || e.status === status).map((e) => ({ messageId: e.messageId, from: e.from, fromAddress: e.fromAddress, subject: e.subject, snippet: e.snippet, attachmentName: e.attachmentName, receivedAt: e.receivedAt, status: e.status, usedFor: e.usedFor }));
      return Response.json({ emails, count: emails.length });
    }

    case "emails/fill": {
      const { messageId, docType } = (await req.json().catch(() => ({}))) as { messageId?: string; docType?: string };
      if (!messageId || !isDocType(docType)) return bad("messageId and a valid docType are required.");
      const email = store.emails.find((e) => e.messageId === messageId);
      if (!email) return bad("Unknown messageId.");
      const result = await intake({
        docType,
        text: `From: ${email.from}\nSubject: ${email.subject}\n\n${email.body}`,
        file: null,
        source: `email from ${email.fromAddress}${email.attachmentName ? ` · ${email.attachmentName}` : ""}`,
      });
      Object.assign(email, { status: "used", usedFor: result.formId });
      return Response.json(result);
    }

    case "intake": {
      const type = req.headers.get("content-type") ?? "";
      let docType: unknown, text = "", file: File | null = null, source = "upload";
      if (type.includes("application/json")) {
        const body = (await req.json().catch(() => ({}))) as { docType?: string; text?: string; source?: string };
        ({ docType } = body);
        text = body.text?.trim() ?? "";
        source = body.source ?? source;
      } else {
        const fd = await req.formData();
        docType = fd.get("docType");
        text = typeof fd.get("text") === "string" ? String(fd.get("text")).trim() : "";
        const f = fd.get("file");
        file = f instanceof File && f.size > 0 ? f : null;
        source = String(fd.get("source") ?? source);
      }
      if (!isDocType(docType)) return bad("docType must be quotation, sales_order or purchase_order.");
      if (!file && !text) return bad("Send a file or some text.");
      const label = `website ${source === "email" ? "email" : "upload"} · ${file ? file.name : "typed or pasted text"}`;
      return Response.json(await intake({ docType, text, file, source: label }));
    }

    case "forms/ordered":
      // demo: nothing is stored, the page already updated itself
      return Response.json({ ok: true, removedLineNos: [], orderedFromCheaper: [] });

    case "submit":
      return submit(await req.json().catch(() => ({})));
  }
  return Response.json({ ok: false, error: "Not found" }, { status: 404 });
}
