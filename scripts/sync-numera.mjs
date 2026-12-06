// Downloads the documents needed for stock & supplier analysis from the Numera Public API
// into .data/numera-snapshot.json. Numera only returns document lines per document and allows
// 60 requests/minute, so the first run takes a few minutes; later runs only fetch documents
// whose updatedAt changed.
//
//   npm run sync:numera            (reads NUMERA_API_URL / NUMERA_API_TOKEN from .env.local)
//
// Dependency-free on purpose: plain Node, no Next.js.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.NUMERA_API_URL?.replace(/\/+$/, "");
const TOKEN = process.env.NUMERA_API_TOKEN;
if (!BASE || !TOKEN) {
  console.error("NUMERA_API_URL and NUMERA_API_TOKEN must be set (in .env.local).");
  process.exit(1);
}

const OUT = path.join(process.cwd(), ".data", "numera-snapshot.json");
const PER_MINUTE = 55; // stay under Numera's 60/min
const PAGE = 100;

// Which documents to keep, and which statuses count (drafts/cancelled never move stock).
const KINDS = {
  salesInvoices: { path: "/sales/invoices", skip: ["DRAFT", "CANCELED", "CANCELLED"] },
  salesCreditNotes: { path: "/sales/credit-notes", skip: ["DRAFT", "CANCELED", "CANCELLED"] },
  salesQuotations: { path: "/sales/quotations", skip: ["CANCELED", "CANCELLED"] },
  salesOrders: { path: "/sales/orders", skip: ["CANCELED", "CANCELLED"] },
  goodsReceipts: { path: "/purchases/receipts", skip: ["DRAFT", "CANCELED", "CANCELLED", "REVERSED_TRANSACTION", "PENDING_DELIVERY"] },
  purchaseOrders: { path: "/purchases/orders", skip: ["DRAFT", "CANCELED", "CANCELLED"] },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamps = [];

async function api(p) {
  for (let attempt = 0; attempt < 5; attempt++) {
    // sliding-window rate limit
    const now = Date.now();
    while (stamps.length && now - stamps[0] > 60_000) stamps.shift();
    if (stamps.length >= PER_MINUTE) await sleep(60_000 - (now - stamps[0]) + 50);
    stamps.push(Date.now());

    const res = await fetch(BASE + p, { headers: { Authorization: `Bearer ${TOKEN}`, Accept: "application/json" } });
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after") || 10) * 1000;
      process.stdout.write(`  rate limited, waiting ${wait / 1000}s\n`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(`${res.status} ${body.code ?? ""} ${body.message ?? ""} (GET ${p.split("?")[0]})`);
    }
    return res.json();
  }
  throw new Error(`Gave up after repeated rate limiting (GET ${p.split("?")[0]})`);
}

async function listAll(p) {
  const out = [];
  for (let offset = 0; ; offset += PAGE) {
    const sep = p.includes("?") ? "&" : "?";
    const page = await api(`${p}${sep}limit=${PAGE}&offset=${offset}`);
    out.push(...page.data);
    if (page.data.length < PAGE || out.length >= (page.meta?.total ?? 0)) return out;
  }
}

async function save(snapshot) {
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT + ".tmp", JSON.stringify(snapshot));
  await rename(OUT + ".tmp", OUT);
}

const started = Date.now();
let snapshot;
try {
  snapshot = JSON.parse(await readFile(OUT, "utf8"));
} catch {
  snapshot = { docs: {} };
}

const me = await api("/me");
console.log(`Company: ${me.data.company.name}`);
snapshot.company = me.data.company.name;
snapshot.companyProfile = (await api("/company")).data;
snapshot.items = await listAll("/items");
snapshot.suppliers = await listAll("/suppliers");
snapshot.customers = await listAll("/customers");
console.log(`Items: ${snapshot.items.length}, suppliers: ${snapshot.suppliers.length}, customers: ${snapshot.customers.length}`);

let fetched = 0;
for (const [kind, { path: p, skip }] of Object.entries(KINDS)) {
  const cached = snapshot.docs[kind] ?? {};
  const listed = (await listAll(p)).filter((d) => !skip.includes(d.status));
  const next = {};
  const todo = [];
  for (const d of listed) {
    if (cached[d.id] && cached[d.id].updatedAt === d.updatedAt) next[d.id] = cached[d.id];
    else todo.push(d);
  }
  console.log(`${kind}: ${listed.length} relevant, ${todo.length} to download`);
  for (const [i, d] of todo.entries()) {
    next[d.id] = (await api(`${p}/${d.id}`)).data;
    fetched++;
    if ((i + 1) % 10 === 0 || i === todo.length - 1) {
      process.stdout.write(`  ${i + 1}/${todo.length}\r`);
      snapshot.docs[kind] = { ...cached, ...next };
      await save(snapshot); // keep progress if interrupted
    }
  }
  if (todo.length) process.stdout.write("\n");
  snapshot.docs[kind] = next; // drops documents that were deleted/cancelled since last sync
}

snapshot.syncedAt = new Date().toISOString();
await save(snapshot);
console.log(`Done: ${fetched} documents downloaded in ${Math.round((Date.now() - started) / 1000)}s -> ${path.relative(process.cwd(), OUT)}`);
