// Builds a quotation draft from a spreadsheet or free text (email, voice transcript) by matching
// it against Numera's customers and items. Used until the n8n workflow is connected, and as a
// deterministic fallback: no AI, just matching.
import "server-only";
import { getMasterData } from "./dashboard";
import { mockCustomers, mockItems } from "./mock";
import type { DraftInvoice, InvoiceLine } from "./types";

type Master = NonNullable<Awaited<ReturnType<typeof getMasterData>>>;
type Item = Master["items"][number];
type Customer = Master["customers"][number];

export async function loadMaster(): Promise<Master> {
  const m = await getMasterData();
  if (m && m.items.length) return m;
  return {
    customers: mockCustomers.map((c) => ({ id: c.code, code: c.code, name: c.name, city: c.city, taxId: c.taxId })),
    items: mockItems.map((i) => ({ code: i.code, name: i.name, unit: i.unit, price: i.price, vatRate: 18 })),
  };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}.,\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const toNumber = (v: unknown) => {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return NaN;
  const t = v.trim().replace(/\s/g, "");
  // 1.234,56 → 1234.56 ; 1,234.56 → 1234.56 ; 12,5 → 12.5
  const clean = /,\d{1,2}$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  return Number(clean.replace(/[^\d.-]/g, ""));
};

/** Edit distance, for typos like "pomegranate" vs Numera's "Pomengranate". */
function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const closeEnough = (word: string, name: string) => name.length >= 5 && Math.abs(word.length - name.length) <= 2 && distance(word, name) <= (name.length >= 8 ? 2 : 1);

/** Index of a typo-tolerant match of `name` in `text` (word by word), or -1. */
function fuzzyIndex(text: string, name: string) {
  const words = name.split(" ").length;
  const re = /\S+/g;
  const tokens: { w: string; at: number }[] = [];
  for (let m = re.exec(text); m; m = re.exec(text)) tokens.push({ w: m[0].replace(/[.,]+$/, ""), at: m.index });
  for (let i = 0; i + words <= tokens.length; i++) {
    const phrase = tokens.slice(i, i + words).map((t) => t.w).join(" ");
    if (closeEnough(phrase, name)) return tokens[i].at;
  }
  return -1;
}

function findItem(cell: string, items: Item[]): Item | undefined {
  const n = norm(cell);
  if (!n) return undefined;
  return (
    items.find((i) => norm(i.code) === n) ??
    items.find((i) => norm(i.name) === n) ??
    items.find((i) => n.includes(norm(i.name)) && norm(i.name).length >= 3) ??
    items.find((i) => norm(i.name).includes(n) && n.length >= 3) ??
    items.find((i) => closeEnough(n, norm(i.name)))
  );
}

function findCustomer(text: string, customers: Customer[]): Customer | undefined {
  const n = norm(text);
  // full name first, then the distinctive first word ("Partner", "Taylor"...)
  return (
    customers.find((c) => n.includes(norm(c.name))) ??
    customers.find((c) => c.code && new RegExp(`\\b${norm(c.code)}\\b`).test(n)) ??
    customers.find((c) => {
      const first = norm(c.name).split(" ")[0];
      return first.length >= 4 && new RegExp(`\\b${first}\\b`).test(n);
    })
  );
}

function isoIn(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function draftFrom(
  source: DraftInvoice["source"],
  master: Master,
  lines: InvoiceLine[],
  customer: Customer | undefined,
  validDays: number,
  warnings: string[],
  notes?: string,
): DraftInvoice {
  const cust = customer ?? master.customers[0];
  if (!customer) warnings.unshift(`No customer recognised — set to ${cust?.name ?? "the first customer"}. Please check.`);
  if (!lines.length) warnings.unshift("No products were recognised. Add them below.");
  return {
    customer: { id: cust?.id, code: cust?.code ?? "", name: cust?.name ?? "", city: cust?.city, taxId: cust?.taxId },
    invoiceDate: isoIn(0),
    dueDate: isoIn(validDays),
    currency: "MKD",
    lines,
    notes,
    confidence: lines.length ? (customer ? 0.9 : 0.7) : 0.3,
    source,
    warnings,
  };
}

const line = (item: Item, quantity: number, unitPrice?: number): InvoiceLine => ({
  itemCode: item.code,
  description: item.name,
  quantity: quantity > 0 ? quantity : 1,
  unit: item.unit,
  unitPrice: unitPrice && unitPrice > 0 ? unitPrice : item.price,
  vatRate: item.vatRate,
});

// ---------------- Spreadsheet (xlsx / csv) ----------------

const HEADERS = {
  item: ["item", "product", "article", "description", "name", "code", "sku", "артикал", "производ", "опис", "šifra", "sifra", "artikal", "produkt", "emertimi"],
  qty: ["qty", "quantity", "amount", "pcs", "количина", "kol", "kolicina", "sasia"],
  price: ["price", "unit price", "цена", "cena", "cmimi", "çmimi"],
};

export function parseCsv(text: string): string[][] {
  const rows = text.split(/\r?\n/).filter((l) => l.trim());
  // the delimiter used on most lines (a title line like "Nova Firma DOOEL Tetovo" has none)
  const score = (d: string) => rows.filter((l) => l.includes(d)).length;
  const delim = [";", "\t", ","].sort((a, b) => score(b) - score(a))[0];
  return rows.map((l) => l.split(delim).map((c) => c.replace(/^"|"$/g, "").trim()));
}

export async function draftFromRows(rows: unknown[][], fileName: string): Promise<DraftInvoice> {
  const master = await loadMaster();
  const cells = rows.map((r) => r.map((c) => (c === null || c === undefined ? "" : String(c))));
  const warnings: string[] = [];

  // header row: the first row that names an item column
  const headerIdx = cells.findIndex((r) => r.some((c) => HEADERS.item.some((h) => norm(c).startsWith(h))));
  const header = headerIdx >= 0 ? cells[headerIdx].map(norm) : [];
  const col = (keys: string[]) => header.findIndex((h) => keys.some((k) => h === k || h.startsWith(k)));
  const itemCols = headerIdx >= 0 ? header.map((h, i) => (HEADERS.item.some((k) => h.startsWith(k)) ? i : -1)).filter((i) => i >= 0) : [0];
  const qtyCol = headerIdx >= 0 ? col(HEADERS.qty) : 1;
  const priceCol = headerIdx >= 0 ? col(HEADERS.price) : 2;

  const lines: InvoiceLine[] = [];
  for (const r of cells.slice(headerIdx + 1)) {
    const label = itemCols.map((i) => r[i]).find((c) => c?.trim());
    if (!label) continue;
    const item = itemCols.map((i) => findItem(r[i] ?? "", master.items)).find(Boolean);
    if (!item) {
      if (!/total|вкупно|ukupno|gjithsej/i.test(label)) warnings.push(`“${label}” is not an item in Numera — skipped.`);
      continue;
    }
    lines.push(line(item, toNumber(r[qtyCol]), toNumber(r[priceCol])));
  }
  const customer = findCustomer(cells.slice(0, Math.max(headerIdx, 0) + 1).flat().join(" "), master.customers) ?? findCustomer(cells.flat().join(" "), master.customers);
  return draftFrom("spreadsheet", master, lines, customer, 15, warnings, `Imported from ${fileName}`);
}

// ---------------- Free text (email, voice transcript) ----------------

const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, fifty: 50, hundred: 100 };

export async function draftFromText(text: string, source: "email" | "voice" | "text"): Promise<DraftInvoice> {
  const master = await loadMaster();
  const warnings: string[] = [];
  const n = norm(text).replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|fifty|hundred)\b/g, (w) => String(NUM_WORDS[w]));

  const lines: InvoiceLine[] = [];
  // longest names first so "red apple" wins over "apple"
  for (const item of [...master.items].sort((a, b) => b.name.length - a.name.length)) {
    const names = [norm(item.name), norm(item.code)].filter((x) => x.length >= 3);
    for (const name of names) {
      if (lines.some((l) => l.itemCode === item.code)) continue;
      const exact = n.indexOf(name);
      const at = exact >= 0 ? exact : fuzzyIndex(n, name);
      if (at < 0) continue;
      const matched = exact >= 0 ? name : n.slice(at).split(" ").slice(0, name.split(" ").length).join(" ");
      // quantity: the closest number in the few words before the item ("10 kg mango", "mango x 10")
      const before = n.slice(Math.max(0, at - 30), at);
      const after = n.slice(at + matched.length, at + matched.length + 20);
      const qBefore = before.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kgs|kilos?|kilograms?|pcs?|pieces?|kom|l|litres?|liters?|units?|x)?\s*(?:of\s+)?$/);
      const qAfter = after.match(/^\s*(?:x|×|:|-)?\s*(\d+(?:[.,]\d+)?)/);
      const qty = toNumber(qBefore?.[1] ?? qAfter?.[1] ?? "1");
      // price: "at 400", "@ 400", "for 400 den/mkd"
      const priceM = n.slice(at, at + 60).match(/(?:at|@|price|по|po)\s*(\d+(?:[.,]\d+)?)/);
      lines.push(line(item, qty, priceM ? toNumber(priceM[1]) : undefined));
      if (!qBefore && !qAfter) warnings.push(`No quantity found for ${item.name} — set to 1.`);
    }
  }
  const days = n.match(/valid (?:for )?(\d+) days?|(\d+) days? valid/);
  return draftFrom(source, master, lines, findCustomer(text, master.customers), days ? Number(days[1] ?? days[2]) : 15, warnings, text.length > 160 ? `${text.slice(0, 157)}…` : text);
}
