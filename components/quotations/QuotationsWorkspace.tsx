"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Mail,
  Mic,
  PenLine,
  Search,
  UploadCloud,
  X,
} from "lucide-react";
import type { CompanyHeader, InvoiceDetail, InvoiceSummary } from "@/lib/invoices";
import type { ApiMeta, DraftInvoice } from "@/lib/types";
import { fmtMoney } from "@/lib/format";
import { ModeBadge } from "@/components/PageHeader";
import { DraftEditor } from "@/components/invoice/DraftEditor";
import { VoiceRecorder } from "@/components/invoice/VoiceRecorder";
import { InvoiceDocument } from "@/components/invoicing/InvoiceDocument";
import { StatusBadge } from "@/components/invoicing/StatusBadge";

type Source = "pdf" | "spreadsheet" | "email" | "voice";
type Flow =
  | { kind: "idle" }
  | { kind: "email" }
  | { kind: "voice" }
  | { kind: "processing"; label: string }
  | { kind: "review"; draft: DraftInvoice; meta: ApiMeta; busy?: boolean }
  | { kind: "done"; draft: DraftInvoice; number: string; meta: ApiMeta };

/** Session key the Invoicing page reads to continue a quotation as an invoice draft. */
export const QUOTE_TO_INVOICE_KEY = "numera-quotation-to-invoice";

const SPREADSHEET = /\.(xlsx|xls|csv)$/i;

function sourceOf(file: File): Source | null {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return "pdf";
  if (SPREADSHEET.test(file.name) || file.type.includes("spreadsheet") || file.type === "text/csv") return "spreadsheet";
  if (file.type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|webm)$/i.test(file.name)) return "voice";
  return null;
}

export function QuotationsWorkspace({
  company,
  quotations,
  defaultId,
}: {
  company: CompanyHeader;
  quotations: InvoiceSummary[];
  defaultId: string | null;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(defaultId);
  const [detail, setDetail] = useState<InvoiceDetail | null>(null);
  const [query, setQuery] = useState("");
  const [flow, setFlow] = useState<Flow>({ kind: "idle" });
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const idle = flow.kind === "idle" || flow.kind === "email" || flow.kind === "voice";

  useEffect(() => {
    if (!selected) return;
    let alive = true;
    fetch(`/api/numera/invoices/${selected}?kind=quotation`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setDetail(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [selected]);

  // ---- Quotation automation: starts as soon as a document, sheet, email or recording is given ----
  async function extract(source: Source, payload: { file?: File | Blob; fileName?: string; text?: string }, label: string) {
    setError(null);
    setFlow({ kind: "processing", label });
    const form = new FormData();
    form.set("source", source);
    if (payload.file) form.set("file", payload.file, payload.fileName ?? "upload");
    if (payload.text) form.set("text", payload.text);
    try {
      const res = await fetch("/api/quotation/extract", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not read the input");
      setFlow({ kind: "review", draft: json.draft, meta: json.meta });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the input");
      setFlow({ kind: "idle" });
    }
  }

  function takeFile(file?: File) {
    if (!file) return;
    const source = sourceOf(file);
    if (!source) {
      setError("Use a PDF, an Excel/CSV file or an audio recording.");
      return;
    }
    const label = { pdf: "Reading", spreadsheet: "Reading the rows of", voice: "Transcribing", email: "" }[source];
    extract(source, { file, fileName: file.name }, `${label} ${file.name}…`);
  }

  async function startManual() {
    setError(null);
    const m = await fetch("/api/numera/master").then((r) => r.json()).catch(() => null);
    const c = m?.customers?.[0];
    const it = m?.items?.[0];
    const today = new Date().toISOString().slice(0, 10);
    setFlow({
      kind: "review",
      meta: { mode: m?.customers?.length ? "live" : "mock", pricesLocked: true },
      draft: {
        customer: c ? { id: c.id, code: c.code, name: c.name, city: c.city } : { code: "", name: "" },
        invoiceDate: today,
        dueDate: new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10),
        currency: "MKD",
        lines: it ? [{ itemCode: it.code, description: it.name, quantity: 1, unit: it.unit, unitPrice: it.price, vatRate: it.vatRate }] : [],
        confidence: 1,
        source: "manual",
      },
    });
  }

  async function create(draft: DraftInvoice, meta: ApiMeta) {
    setError(null);
    setFlow({ kind: "review", draft, meta, busy: true });
    try {
      const res = await fetch("/api/quotation/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not create the quotation");
      setFlow({ kind: "done", draft, number: json.quotation.number ?? json.quotation.id, meta: json.meta });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the quotation");
      setFlow({ kind: "review", draft, meta });
    }
  }

  function continueAsInvoice(draft: DraftInvoice) {
    const today = new Date().toISOString().slice(0, 10);
    sessionStorage.setItem(
      QUOTE_TO_INVOICE_KEY,
      JSON.stringify({ ...draft, invoiceDate: today, dueDate: new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10), source: "text", warnings: [] }),
    );
    router.push("/sales/invoicing");
  }

  const reset = () => {
    setFlow({ kind: "idle" });
    setEmail("");
    setError(null);
  };

  // Dropping a file anywhere on the page starts the automation.
  useEffect(() => {
    if (!idle) return;
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      takeFile(e.dataTransfer?.files[0]);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- takeFile only uses setters
  }, [idle]);

  const q = query.trim().toLowerCase();
  const list = q ? quotations.filter((i) => `${i.number} ${i.customer}`.toLowerCase().includes(q)) : quotations;

  const tiles = [
    { id: "pdf", icon: FileText, title: "PDF", text: "Customer request or offer" },
    { id: "spreadsheet", icon: FileSpreadsheet, title: "Excel / CSV", text: "Product list with quantities" },
    { id: "email", icon: Mail, title: "Email", text: "Paste the customer's email" },
    { id: "voice", icon: Mic, title: "Voice", text: "Record or upload a call" },
  ] as const;

  function openTile(id: (typeof tiles)[number]["id"]) {
    if (id === "pdf" || id === "spreadsheet") fileInput.current?.click();
    else setFlow(flow.kind === id ? { kind: "idle" } : { kind: id });
  }

  return (
    <div className="space-y-5">
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-brand-600/10 backdrop-blur-[2px]">
          <div className="rounded-2xl border-2 border-dashed border-brand-500 bg-white px-10 py-8 text-center shadow-xl">
            <UploadCloud className="mx-auto size-9 text-brand-600" />
            <p className="mt-2 font-semibold text-gray-900">Drop a PDF, Excel/CSV or recording</p>
            <p className="text-sm text-gray-500">The quotation is prepared automatically</p>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
          <button onClick={() => setError(null)} aria-label="Dismiss">
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* ---- Inputs: giving any of them starts the automation ---- */}
      {idle && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <p className="font-medium text-gray-900">New quotation</p>
              <p className="text-sm text-gray-500">
                Give us what the customer sent: the quotation is filled in automatically. Or drop a file anywhere on this page.
              </p>
            </div>
            <button className="btn btn-ghost" onClick={startManual}>
              <PenLine className="size-4" /> Fill in manually
            </button>
          </div>
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
            {tiles.map((t) => {
              const active = flow.kind === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => openTile(t.id)}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors ${
                    active ? "border-brand-500 bg-brand-50" : "border-line hover:border-brand-200 hover:bg-gray-50"
                  }`}
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
                    <t.icon className="size-5" />
                  </span>
                  <span>
                    <span className="block font-medium text-gray-900">{t.title}</span>
                    <span className="text-sm text-gray-500">{t.text}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.xlsx,.xls,.csv,application/pdf,text/csv"
            className="hidden"
            onChange={(e) => {
              takeFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <input
            ref={audioInput}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              takeFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          {flow.kind === "email" && (
            <form
              className="space-y-3 border-t border-line p-5"
              onSubmit={(e) => {
                e.preventDefault();
                extract("email", { text: email }, "Reading the email…");
              }}
            >
              <textarea
                autoFocus
                className="input min-h-40 font-mono text-[13px]"
                placeholder={"From: purchasing@partnerco.mk\nSubject: Offer request\n\nHello, please send us an offer for 20 kg mango, 15 kg kiwi and 10 kg pomegranate. Valid for 30 days.\n\nPartner & Co"}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button className="btn btn-primary" disabled={!email.trim()}>
                Prepare quotation <ArrowRight className="size-4" />
              </button>
            </form>
          )}

          {flow.kind === "voice" && (
            <div className="border-t border-line">
              <VoiceRecorder
                onDone={(audio, transcript) =>
                  extract("voice", { file: audio, fileName: "recording.webm", text: transcript }, "Transcribing the recording…")
                }
              />
              <p className="-mt-4 pb-5 text-center text-sm text-gray-500">
                or{" "}
                <button className="font-medium text-brand-600 hover:text-brand-700" onClick={() => audioInput.current?.click()}>
                  upload a recording
                </button>{" "}
                (mp3, wav, m4a)
              </p>
            </div>
          )}
        </div>
      )}

      {flow.kind === "processing" && (
        <div className="card flex flex-col items-center gap-4 px-6 py-16 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-brand-50">
            <Loader2 className="size-7 animate-spin text-brand-600" />
          </span>
          <div>
            <p className="font-medium text-gray-900">{flow.label}</p>
            <p className="mt-1 text-sm text-gray-500">Finding the customer and products in your Numera data.</p>
          </div>
        </div>
      )}

      {flow.kind === "review" && (
        <>
          <button className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900" onClick={reset} disabled={flow.busy}>
            <ArrowLeft className="size-4" /> Back to quotations
          </button>
          <DraftEditor
            kind="quotation"
            initial={flow.draft}
            meta={flow.meta}
            busy={Boolean(flow.busy)}
            onApprove={(d) => create(d, flow.meta)}
            onReject={reset}
          />
        </>
      )}

      {flow.kind === "done" && (
        <div className="card flex flex-wrap items-center gap-4 px-5 py-4">
          <CheckCircle2 className="size-8 shrink-0 text-emerald-500" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-gray-900">
              Quotation {flow.number} created for {flow.draft.customer.name}
            </p>
            <p className="text-sm text-gray-500">
              {flow.meta.mode === "live" ? "It's saved in Numera as a draft, ready to send to the customer." : "Demo mode: nothing was saved to Numera."}
              {flow.meta.note ? ` ${flow.meta.note}` : ""}
            </p>
          </div>
          <ModeBadge mode={flow.meta.mode} />
          <button className="btn btn-ghost" onClick={reset}>
            Done
          </button>
          <button className="btn btn-primary" onClick={() => continueAsInvoice(flow.draft)}>
            Continue to invoice <ArrowRight className="size-4" />
          </button>
        </div>
      )}

      {/* ---- Quotations: list + selected document ---- */}
      {idle && (
        <div className="grid items-start gap-5 xl:grid-cols-[360px_1fr]">
          <div className="card overflow-hidden">
            <div className="border-b border-line p-3">
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
                <input className="input pl-9" placeholder="Search number or customer" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
            </div>
            <ul className="max-h-[640px] overflow-y-auto">
              {list.map((d) => (
                <li key={d.id}>
                  <button
                    onClick={() => setSelected(d.id)}
                    className={`flex w-full items-start justify-between gap-3 border-b border-line px-4 py-3 text-left text-sm last:border-0 ${
                      selected === d.id ? "bg-brand-50/70" : "hover:bg-gray-50"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="num block font-medium text-gray-900">{d.number}</span>
                      <span className="block truncate text-gray-600">{d.customer}</span>
                      <span className="num text-xs text-gray-500">
                        {d.date}
                        {d.validUntil ? ` · valid until ${d.validUntil}` : ""}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="num font-medium text-gray-900">{fmtMoney(d.total, d.currency)}</span>
                      <StatusBadge status={d.status} />
                    </span>
                  </button>
                </li>
              ))}
              {list.length === 0 && (
                <li className="px-4 py-8 text-center text-sm text-gray-500">{quotations.length ? `No quotations match “${query}”.` : "No quotations yet."}</li>
              )}
            </ul>
            <p className="border-t border-line px-4 py-2 text-xs text-gray-500">{quotations.length} quotations</p>
          </div>

          {detail ? (
            <InvoiceDocument kind="quotation" invoice={detail} company={company} />
          ) : (
            <div className="card flex h-64 items-center justify-center text-sm text-gray-500">
              {selected ? <Loader2 className="size-5 animate-spin text-brand-600" /> : "Create your first quotation above"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
