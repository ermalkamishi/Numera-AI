// Client-side rules for the FlowOps review form: estimated totals, local validation and
// placing/re-checking the `issues` array as the user edits (contract: "Unknown data and errors").
import { isPurchase, type FlowOpsForm, type FormLine, type Issue, type Lookups } from "./types";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Line total excl. VAT and the form's estimated totals (Numera returns the real ones on submit). */
export function withTotals(form: FlowOpsForm): FlowOpsForm {
  let exclTax = 0;
  let tax = 0;
  const lines = form.lines.map((l) => {
    const gross = (l.quantity ?? 0) * (l.unitPrice ?? 0);
    const rate = (l.taxRate ?? 0) / 100;
    const net = form.pricesIncludeTax ? gross / (1 + rate) : gross;
    exclTax += net;
    tax += net * rate;
    return { ...l, amountExclTax: round2(net) };
  });
  return { ...form, lines, totals: { exclTax: round2(exclTax), tax: round2(tax), inclTax: round2(exclTax + tax), estimate: true } };
}

export function nextLineNo(form: FlowOpsForm) {
  return form.lines.reduce((m, l) => Math.max(m, l.lineNo), 0) + 1;
}

export function emptyLine(lineNo: number): FormLine {
  return {
    lineNo,
    itemCode: null,
    itemId: null,
    itemName: null,
    descriptionOnDocument: "",
    matched: false,
    quantity: 1,
    unit: null,
    allowedUnits: [],
    unitPrice: null,
    priceSource: null,
    priceOnDocument: null,
    overridePrice: false,
    taxRate: null,
    amountExclTax: 0,
  };
}

/** Fill a line from a Numera item picked in the product dropdown. */
export function applyItem(line: FormLine, item: Lookups["items"][number], form: FlowOpsForm): FormLine {
  const purchase = isPurchase(form.docType);
  const units = (purchase ? item.purchaseUnits : item.salesUnits).filter(Boolean);
  const price = purchase ? item.purchasePrice : item.salesPrice;
  return {
    ...line,
    itemCode: item.code,
    itemId: item.id,
    itemName: item.name,
    matched: true,
    allowedUnits: units,
    unit: line.unit && units.includes(line.unit) ? line.unit : (units[0] ?? line.unit ?? null),
    // a purchase line keeps a price the user or the document already gave
    unitPrice: purchase && line.unitPrice ? line.unitPrice : price ? price : null,
    priceSource: purchase && line.unitPrice ? line.priceSource : price ? (purchase ? "numera_purchase_price" : "numera_price_list") : null,
    overridePrice: false,
    taxRate: item.taxRate ?? line.taxRate ?? 18,
  };
}

/** Lines get numbered 1..n before submit so Numera's answer points at the right row. */
export function renumber(form: FlowOpsForm): FlowOpsForm {
  return { ...form, lines: form.lines.map((l, i) => ({ ...l, lineNo: i + 1 })) };
}

// ---------------- Issues ----------------

export type Target = { kind: "party" } | { kind: "line"; lineNo: number; column: string } | { kind: "banner" };

export function targetOf(issue: Issue): Target {
  if (issue.field === "party") return { kind: "party" };
  if (issue.field === "line" && issue.lineNo != null) return { kind: "line", lineNo: issue.lineNo, column: issue.column || "itemCode" };
  return { kind: "banner" };
}

const BANNER_FIXED_BY_LINES = new Set(["NO_LINES", "AI_UNREADABLE"]);

function valueAt(form: FlowOpsForm, t: Target): unknown {
  if (t.kind === "party") return form.party?.id ?? null;
  if (t.kind === "line") {
    const line = form.lines.find((l) => l.lineNo === t.lineNo);
    if (!line) return undefined; // line deleted
    if (t.column === "itemCode" || t.column === "itemId") return line.itemCode || line.itemId || null;
    return (line as unknown as Record<string, unknown>)[t.column] ?? null;
  }
  return null;
}

const filled = (v: unknown) => v !== null && v !== undefined && v !== "" && !(typeof v === "number" && v <= 0);

/** An issue as it arrived, with the value its field had then. */
export interface TrackedIssue {
  issue: Issue;
  target: Target;
  initial: unknown;
  version: number; // form version when it arrived
}

export function trackIssues(issues: Issue[] | null | undefined, problems: string[] | undefined, form: FlowOpsForm, version: number): TrackedIssue[] {
  const list: Issue[] = issues?.length
    ? issues
    : (problems ?? []).map((message) => ({ severity: "error" as const, code: "PROBLEM", field: "document", lineNo: null, column: null, message }));
  return list.map((issue) => {
    const target = targetOf(issue);
    return { issue, target, initial: valueAt(form, target), version };
  });
}

/** Still showing? An issue is fixed once its field has a (new) value — no extra call needed. */
export function isOpen(t: TrackedIssue, form: FlowOpsForm, version: number) {
  if (t.target.kind === "banner") {
    if (BANNER_FIXED_BY_LINES.has(t.issue.code)) return form.lines.length === 0;
    // other document-level messages stay until the user changes something
    return version === t.version;
  }
  const now = valueAt(form, t.target);
  if (now === undefined) return false; // its line was removed
  // "Numera does not allow changing its price / VAT": fixed as soon as that cell is back to Numera's value
  if (t.issue.code.includes("OVERRIDE") && t.target.kind === "line") {
    const lineNo = t.target.lineNo;
    const line = form.lines.find((l) => l.lineNo === lineNo);
    if (!line) return false;
    if (t.target.column === "taxRate") return Boolean(line.overrideTax);
    return line.listPrice != null && line.unitPrice !== line.listPrice;
  }
  if (t.issue.severity === "warning") return JSON.stringify(now) === JSON.stringify(t.initial);
  return !filled(now) || JSON.stringify(now) === JSON.stringify(t.initial);
}

/** Problems the website itself can see, so Submit stays locked until they're fixed. */
export function localProblems(form: FlowOpsForm): { target: Target; message: string }[] {
  const out: { target: Target; message: string }[] = [];
  const who = isPurchase(form.docType) ? "supplier" : "customer";
  if (!form.party?.id) out.push({ target: { kind: "party" }, message: `Pick a ${who}.` });
  if (!form.lines.length) out.push({ target: { kind: "banner" }, message: "Add at least one product." });
  form.lines.forEach((l, i) => {
    if (!l.itemCode && !l.itemId) out.push({ target: { kind: "line", lineNo: l.lineNo, column: "itemCode" }, message: `Line ${i + 1}: pick a product.` });
    if (!l.quantity || l.quantity <= 0) out.push({ target: { kind: "line", lineNo: l.lineNo, column: "quantity" }, message: `Line ${i + 1}: enter a quantity.` });
    // Numera has no sales price for this product, so it refuses the line unless we send one
    if (!isPurchase(form.docType) && (l.itemCode || l.itemId) && l.priceSource !== "numera_price_list" && (l.unitPrice == null || l.unitPrice <= 0))
      out.push({ target: { kind: "line", lineNo: l.lineNo, column: "unitPrice" }, message: `Line ${i + 1}: Numera has no price for this product, enter one.` });
  });
  return out;
}
