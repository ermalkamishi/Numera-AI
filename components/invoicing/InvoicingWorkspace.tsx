"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, FileUp, Keyboard, Loader2, Mic, Search, Sparkles, UploadCloud, X } from "lucide-react";
import type { CompanyHeader, InvoiceDetail, InvoiceSummary } from "@/lib/invoices";
import type { ApiMeta, DraftInvoice } from "@/lib/types";
import { fmtMoney } from "@/lib/format";
import { ModeBadge } from "@/components/PageHeader";
import { DraftEditor } from "@/components/invoice/DraftEditor";
import { VoiceRecorder } from "@/components/invoice/VoiceRecorder";
import { InvoiceDocument } from "./InvoiceDocument";
import { StatusBadge } from "./StatusBadge";
import { StockCheck } from "./StockCheck";
import { QUOTE_TO_INVOICE_KEY } from "@/components/quotations/QuotationsWorkspace";

type Flow =
  | { kind: "idle" }
  | { kind: "dictate" }
  | { kind: "type" }
  | { kind: "processing"; label: string }
  | { kind: "review"; draft: DraftInvoice; meta: ApiMeta; busy?: boolean }
  | { kind: "done"; draft: DraftInvoice; number: string; meta: ApiMeta };

export function InvoicingWorkspace({
  company,
  invoices,
  defaultId,
}: {
  company: CompanyHeader;
  invoices: InvoiceSummary[];
  defaultId: string | null;
}) {
  const [selected, setSelected] = useState<string | null>(defaultId);
  const [detail, setDetail] = useState<InvoiceDetail | null>(null);
  const [query, setQuery] = useState("");
  const [flow, setFlow] = useState<Flow>({ kind: "idle" });
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const busy = flow.kind === "processing" || flow.kind === "review" || flow.kind === "done";

  // Arriving from a quotation ("Continue to invoice"): open its lines as an invoice draft.
  useEffect(() => {
    const raw = sessionStorage.getItem(QUOTE_TO_INVOICE_KEY);
    if (!raw) return;
    sessionStorage.removeItem(QUOTE_TO_INVOICE_KEY);
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hand-off from the Quotations page
      setFlow({ kind: "review", draft: JSON.parse(raw), meta: { mode: "live", pricesLocked: true, note: "From quotation" } });
    } catch {
      /* ignore a malformed hand-off */
    }
  }, []);

  // Load the selected invoice's lines.
  useEffect(() => {
    if (!selected) return;
    let alive = true;
    fetch(`/api/numera/invoices/${selected}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setDetail(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [selected]);

  // ---- AI invoice automation: starts by itself as soon as an invoice is given ----
  async function extract(form: FormData, label: string) {
    setError(null);
    setFlow({ kind: "processing", label });
    try {
      const res = await fetch("/api/invoice/extract", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "The AI could not read this invoice");
      setFlow({ kind: "review", draft: json.draft, meta: json.meta });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The AI could not read this invoice");
      setFlow({ kind: "idle" });
    }
  }

  function takeFile(file?: File) {
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please drop a PDF file.");
      return;
    }
    const f = new FormData();
    f.set("file", file);
    extract(f, `Reading ${file.name}…`);
  }

  async function approve(draft: DraftInvoice, meta: ApiMeta) {
    setError(null);
    setFlow({ kind: "review", draft, meta, busy: true });
    try {
      const res = await fetch("/api/invoice/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not create the invoice");
      setFlow({ kind: "done", draft, number: json.invoice.number ?? json.invoice.id, meta: json.meta });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the invoice");
      setFlow({ kind: "review", draft, meta });
    }
  }

  const reset = () => {
    setFlow({ kind: "idle" });
    setText("");
    setError(null);
  };

  // Dropping a PDF anywhere on the page starts the automation.
  useEffect(() => {
    if (busy) return;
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
  }, [busy]);

  const q = query.trim().toLowerCase();
  const list = q ? invoices.filter((i) => `${i.number} ${i.customer}`.toLowerCase().includes(q)) : invoices;

  return (
    <div className="space-y-5">
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-brand-600/10 backdrop-blur-[2px]">
          <div className="rounded-2xl border-2 border-dashed border-brand-500 bg-white px-10 py-8 text-center shadow-xl">
            <UploadCloud className="mx-auto size-9 text-brand-600" />
            <p className="mt-2 font-semibold text-gray-900">Drop the invoice PDF</p>
            <p className="text-sm text-gray-500">The AI will prepare a draft automatically</p>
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

      {/* ---- Import bar: giving an invoice is the trigger ---- */}
      {(flow.kind === "idle" || flow.kind === "dictate" || flow.kind === "type") && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-4 px-5 py-4">
            
            <div className="min-w-0 flex-1">
              <p className="font-medium text-gray-900">New invoice from a document or your voice</p>
              <p className="text-sm text-gray-500">
                Drop a PDF anywhere on this page, dictate or type it. A draft is prepared automatically for you to check.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary" onClick={() => fileInput.current?.click()}>
                <FileUp className="size-4" /> Upload PDF
              </button>
              <button
                className={`btn btn-ghost ${flow.kind === "dictate" ? "border-brand-500 text-brand-700" : ""}`}
                onClick={() => setFlow(flow.kind === "dictate" ? { kind: "idle" } : { kind: "dictate" })}
              >
                <Mic className="size-4" /> Dictate
              </button>
              <button
                className={`btn btn-ghost ${flow.kind === "type" ? "border-brand-500 text-brand-700" : ""}`}
                onClick={() => setFlow(flow.kind === "type" ? { kind: "idle" } : { kind: "type" })}
              >
                <Keyboard className="size-4" /> Type
              </button>
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                takeFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>

          {flow.kind === "dictate" && (
            <div className="border-t border-line">
              <VoiceRecorder
                onDone={(audio, transcript) => {
                  const f = new FormData();
                  f.set("audio", audio, "dictation.webm");
                  if (transcript) f.set("text", transcript);
                  extract(f, "Transcribing and understanding your dictation…");
                }}
              />
            </div>
          )}
          {flow.kind === "type" && (
            <form
              className="space-y-3 border-t border-line p-5"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData();
                f.set("text", text);
                extract(f, "Understanding your request…");
              }}
            >
              <textarea
                autoFocus
                className="input min-h-28"
                placeholder="e.g. Invoice Partner &amp; Co for 10 kg mango and 5 kg kiwi, due in 15 days."
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <button className="btn btn-primary" disabled={!text.trim()}>
                Prepare draft
              </button>
            </form>
          )}
        </div>
      )}

      {/* ---- Automation in progress ---- */}
      {flow.kind === "processing" && (
        <div className="card flex flex-col items-center gap-4 px-6 py-16 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-brand-50">
            <Loader2 className="size-7 animate-spin text-brand-600" />
          </span>
          <div>
            <p className="font-medium text-gray-900">{flow.label}</p>
            <p className="mt-1 text-sm text-gray-500">Matching the customer and items with your Numera data.</p>
          </div>
        </div>
      )}

      {flow.kind === "review" && (
        <>
          <button className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900" onClick={reset} disabled={flow.busy}>
            <ArrowLeft className="size-4" /> Back to invoices
          </button>
          <DraftEditor initial={flow.draft} meta={flow.meta} busy={Boolean(flow.busy)} onApprove={(d) => approve(d, flow.meta)} onReject={reset} />
        </>
      )}

      {flow.kind === "done" && (
        <>
          <div className="card flex flex-wrap items-center gap-4 px-5 py-4">
            <CheckCircle2 className="size-8 shrink-0 text-emerald-500" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-gray-900">
                Draft invoice {flow.number} created for {flow.draft.customer.name}
              </p>
              <p className="text-sm text-gray-500">
                {flow.meta.mode === "live"
                  ? "It's waiting in Numera under Sales → Invoicing, ready to confirm."
                  : "Demo mode: nothing was saved to Numera."}
                {flow.meta.note ? ` ${flow.meta.note}` : ""}
              </p>
            </div>
            <ModeBadge mode={flow.meta.mode} />
            <button className="btn btn-ghost" onClick={reset}>
              Done
            </button>
          </div>
          {/* Stock & supplier automation runs by itself after the invoice is created */}
          <StockCheck itemCodes={flow.draft.lines.map((l) => l.itemCode).filter(Boolean)} />
        </>
      )}

      {/* ---- Invoices: list + selected document ---- */}
      {(flow.kind === "idle" || flow.kind === "dictate" || flow.kind === "type") && (
        <div className="grid items-start gap-5 xl:grid-cols-[360px_1fr]">
          <div className="card overflow-hidden">
            <div className="border-b border-line p-3">
              <label className="relative block">
                <input className="input pl-9" placeholder="Search number or customer" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
            </div>
            <ul className="max-h-[640px] overflow-y-auto">
              {list.map((inv) => (
                <li key={inv.id}>
                  <button
                    onClick={() => setSelected(inv.id)}
                    className={`flex w-full items-start justify-between gap-3 border-b border-line px-4 py-3 text-left text-sm last:border-0 ${
                      selected === inv.id ? "bg-brand-50/70" : "hover:bg-gray-50"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="num block font-medium text-gray-900">{inv.number}</span>
                      <span className="block truncate text-gray-600">{inv.customer}</span>
                      <span className="num text-xs text-gray-500">{inv.date}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="num font-medium text-gray-900">{fmtMoney(inv.total, inv.currency)}</span>
                      <StatusBadge status={inv.status} />
                    </span>
                  </button>
                </li>
              ))}
              {list.length === 0 && <li className="px-4 py-8 text-center text-sm text-gray-500">No invoices match “{query}”.</li>}
            </ul>
            <p className="border-t border-line px-4 py-2 text-xs text-gray-500">{invoices.length} invoices</p>
          </div>

          {detail ? (
            <InvoiceDocument invoice={detail} company={company} />
          ) : (
            <div className="card flex h-64 items-center justify-center text-sm text-gray-500">
              {selected ? <Loader2 className="size-5 animate-spin text-brand-600" /> : "Select an invoice"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
