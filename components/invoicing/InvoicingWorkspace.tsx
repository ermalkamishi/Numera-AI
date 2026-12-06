"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, FileUp, Keyboard, Mic } from "lucide-react";
import { toast } from "sonner";
import type { CompanyHeader, InvoiceDetail, InvoiceSummary } from "@/lib/invoices";
import type { ApiMeta, DraftInvoice } from "@/lib/types";
import { ModeBadge } from "@/components/PageHeader";
import { DraftEditor } from "@/components/invoice/DraftEditor";
import { VoiceRecorder } from "@/components/invoice/VoiceRecorder";
import { InvoiceDocument } from "./InvoiceDocument";
import { DocumentList, DocumentSkeleton, DropOverlay, ErrorAlert, ProcessingCard } from "@/components/documents/DocumentParts";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { StockCheck } from "./StockCheck";
import { QUOTE_TO_INVOICE_KEY } from "@/lib/handoff";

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
      const number = json.invoice.number ?? json.invoice.id;
      setFlow({ kind: "done", draft, number, meta: json.meta });
      toast.success(`Draft invoice ${number} created`, { description: draft.customer.name });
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

  const inputOpen = flow.kind === "idle" || flow.kind === "dictate" || flow.kind === "type";

  return (
    <div className="space-y-5">
      {dragging && <DropOverlay title="Drop the invoice PDF" text="A draft is prepared automatically" />}
      {error && <ErrorAlert message={error} onClose={() => setError(null)} />}

      {/* ---- Import bar: giving an invoice is the trigger ---- */}
      {inputOpen && (
        <Card className="gap-0 py-0">
          <CardContent className="flex flex-wrap items-center gap-4 py-4">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-foreground">New invoice from a document or your voice</p>
              <p className="text-sm text-muted-foreground">
                Drop a PDF anywhere on this page, dictate or type it. A draft is prepared automatically for you to check.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="lg" onClick={() => fileInput.current?.click()}>
                <FileUp /> Upload PDF
              </Button>
              <ToggleGroup
                type="single"
                variant="outline"
                size="lg"
                value={flow.kind === "idle" ? "" : flow.kind}
                onValueChange={(v) => setFlow(v === "dictate" || v === "type" ? { kind: v } : { kind: "idle" })}
              >
                <ToggleGroupItem value="dictate" className="px-3">
                  <Mic /> Dictate
                </ToggleGroupItem>
                <ToggleGroupItem value="type" className="px-3">
                  <Keyboard /> Type
                </ToggleGroupItem>
              </ToggleGroup>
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
          </CardContent>

          {flow.kind === "dictate" && (
            <div className="border-t">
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
              className="space-y-3 border-t p-4"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData();
                f.set("text", text);
                extract(f, "Understanding your request…");
              }}
            >
              <Textarea
                autoFocus
                className="min-h-28 bg-card"
                placeholder="e.g. Invoice Partner & Co for 10 kg mango and 5 kg kiwi, due in 15 days."
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <Button size="lg" disabled={!text.trim()}>
                Prepare draft
              </Button>
            </form>
          )}
        </Card>
      )}

      {/* ---- Automation in progress ---- */}
      {flow.kind === "processing" && <ProcessingCard label={flow.label} text="Matching the customer and items with your Numera data." />}

      {flow.kind === "review" && (
        <>
          <Button variant="ghost" className="-ml-2 text-muted-foreground" onClick={reset} disabled={flow.busy}>
            <ArrowLeft /> Back to invoices
          </Button>
          <DraftEditor initial={flow.draft} meta={flow.meta} busy={Boolean(flow.busy)} onApprove={(d) => approve(d, flow.meta)} onReject={reset} />
        </>
      )}

      {flow.kind === "done" && (
        <>
          <Card>
            <CardContent className="flex flex-wrap items-center gap-4">
              <CheckCircle2 className="size-8 shrink-0 text-emerald-500" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">
                  Draft invoice {flow.number} created for {flow.draft.customer.name}
                </p>
                <p className="text-sm text-muted-foreground">
                  {flow.meta.mode === "live" ? "It's waiting in Numera under Sales → Invoicing, ready to confirm." : "Demo mode: nothing was saved to Numera."}
                  {flow.meta.note ? ` ${flow.meta.note}` : ""}
                </p>
              </div>
              <ModeBadge mode={flow.meta.mode} />
              <Button variant="outline" size="lg" onClick={reset}>
                Done
              </Button>
            </CardContent>
          </Card>
          {/* Stock & supplier automation runs by itself after the invoice is created */}
          <StockCheck itemCodes={flow.draft.lines.map((l) => l.itemCode).filter(Boolean)} />
        </>
      )}

      {/* ---- Invoices: list + selected document ---- */}
      {inputOpen && (
        <div className="grid items-start gap-5 xl:grid-cols-[360px_1fr]">
          <DocumentList docs={invoices} selected={selected} onSelect={setSelected} noun="invoices" />
          {detail ? <InvoiceDocument invoice={detail} company={company} /> : <DocumentSkeleton empty={selected ? undefined : "Select an invoice"} />}
        </div>
      )}
    </div>
  );
}
