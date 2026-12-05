"use client";

import { useState } from "react";
import { CheckCircle2, FileText, Keyboard, Loader2, Mic, RotateCcw, Sparkles } from "lucide-react";
import type { ApiMeta, DraftInvoice } from "@/lib/types";
import { ModeBadge } from "@/components/PageHeader";
import { PdfDropzone } from "./PdfDropzone";
import { VoiceRecorder } from "./VoiceRecorder";
import { DraftEditor } from "./DraftEditor";

type Tab = "pdf" | "voice" | "text";
type Stage =
  | { kind: "input" }
  | { kind: "processing"; label: string }
  | { kind: "review"; draft: DraftInvoice; meta: ApiMeta }
  | { kind: "approving"; draft: DraftInvoice; meta: ApiMeta }
  | { kind: "done"; number: string; meta: ApiMeta };

const tabs: { id: Tab; label: string; icon: typeof FileText }[] = [
  { id: "pdf", label: "Upload PDF", icon: FileText },
  { id: "voice", label: "Dictate", icon: Mic },
  { id: "text", label: "Type", icon: Keyboard },
];

export function InvoiceAutomation() {
  const [tab, setTab] = useState<Tab>("pdf");
  const [stage, setStage] = useState<Stage>({ kind: "input" });
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function extract(form: FormData, label: string) {
    setError(null);
    setStage({ kind: "processing", label });
    try {
      const res = await fetch("/api/invoice/extract", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Extraction failed");
      setStage({ kind: "review", draft: json.draft, meta: json.meta });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Extraction failed");
      setStage({ kind: "input" });
    }
  }

  async function approve(draft: DraftInvoice, meta: ApiMeta) {
    setError(null);
    setStage({ kind: "approving", draft, meta });
    try {
      const res = await fetch("/api/invoice/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not create invoice");
      setStage({ kind: "done", number: json.invoice.number ?? json.invoice.id, meta: json.meta });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create invoice");
      setStage({ kind: "review", draft, meta });
    }
  }

  const reset = () => {
    setStage({ kind: "input" });
    setError(null);
    setText("");
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {stage.kind === "input" && (
        <div className="card">
          <div className="flex gap-1 border-b border-line px-4 pt-3">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`-mb-px inline-flex items-center gap-2 border-b-2 px-3 pb-3 text-sm font-medium ${
                  tab === id ? "border-brand-600 text-brand-700" : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
          <div className="p-6">
            {tab === "pdf" && (
              <PdfDropzone
                onFile={(file) => {
                  const f = new FormData();
                  f.set("file", file);
                  extract(f, `Reading ${file.name}…`);
                }}
              />
            )}
            {tab === "voice" && (
              <VoiceRecorder
                onDone={(audio, transcript) => {
                  const f = new FormData();
                  f.set("audio", audio, "dictation.webm");
                  if (transcript) f.set("text", transcript);
                  extract(f, "Transcribing and understanding your dictation…");
                }}
              />
            )}
            {tab === "text" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData();
                  f.set("text", text);
                  extract(f, "Understanding your request…");
                }}
                className="space-y-3"
              >
                <textarea
                  className="input min-h-36"
                  placeholder="e.g. Invoice Nova Market Bitola for 24 kg Ajvar at 400 denars and 50 litres of sunflower oil at 120, due in 15 days."
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
                <button className="btn btn-primary" disabled={!text.trim()}>
                  <Sparkles className="size-4" /> Create draft
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {stage.kind === "processing" && (
        <div className="card flex flex-col items-center gap-4 px-6 py-16 text-center">
          <div className="relative grid size-14 place-items-center rounded-2xl bg-brand-50">
            <Loader2 className="size-7 animate-spin text-brand-600" />
          </div>
          <div>
            <p className="font-medium text-gray-900">{stage.label}</p>
            <p className="mt-1 text-sm text-gray-500">Matching customer and items against your Numera master data.</p>
          </div>
        </div>
      )}

      {(stage.kind === "review" || stage.kind === "approving") && (
        <DraftEditor
          initial={stage.draft}
          meta={stage.meta}
          busy={stage.kind === "approving"}
          onApprove={(d) => approve(d, stage.meta)}
          onReject={reset}
        />
      )}

      {stage.kind === "done" && (
        <div className="card flex flex-col items-center gap-4 px-6 py-14 text-center">
          <CheckCircle2 className="size-12 text-emerald-500" />
          <div>
            <p className="text-lg font-semibold text-gray-900">Draft invoice {stage.number} created</p>
            <p className="mt-1 text-sm text-gray-500">
              {stage.meta.mode === "live"
                ? "You can find it in Numera under Sales → Outbound Invoices, ready to post."
                : "Demo mode: nothing was saved to Numera."}
            </p>
          </div>
          <ModeBadge mode={stage.meta.mode} note={stage.meta.note} />
          <button className="btn btn-ghost" onClick={reset}>
            <RotateCcw className="size-4" /> Create another
          </button>
        </div>
      )}
    </div>
  );
}
