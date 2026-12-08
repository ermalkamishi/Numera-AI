"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, ClipboardPaste, Loader2, Mail, Mic, PenLine, RotateCw, Upload } from "lucide-react";
import { toast } from "sonner";
import { callFlowOps, FlowOpsDown, isAbort, messageOf } from "@/lib/flowops/client";
import { emptyLine, renumber, trackIssues, withTotals, type TrackedIssue } from "@/lib/flowops/formLogic";
import {
  DOC_TYPES,
  INTAKE_ACCEPT,
  isAcceptedFile,
  type DocType,
  type FlowOpsForm,
  type InboxEmail,
  type IntakeResponse,
  type Lookups,
  type PurchaseOrderSuggestion,
  type SavedForm,
  type SubmitResponse,
} from "@/lib/flowops/types";
import type { CompanyHeader, DocKind, InvoiceDetail, InvoiceSummary } from "@/lib/invoices";
import { QUOTE_TO_INVOICE_KEY } from "@/lib/handoff";
import { fmtMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { VoiceRecorder } from "@/components/invoice/VoiceRecorder";
import { InvoiceDocument } from "@/components/invoicing/InvoiceDocument";
import { DocumentList, DocumentSkeleton, DropOverlay, ErrorAlert } from "@/components/documents/DocumentParts";
import { EmailPicker } from "./EmailPicker";
import { FormEditor, type Banner } from "./FormEditor";
import { SavedForms } from "./SavedForms";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const AI_TIMEOUT = 125_000; // contract: intake/fill take 10–40 s; give up after 120 s

/** One form open in the editor. Suggestions open on top of the form they came from. */
interface Session {
  key: number;
  title: string;
  origin: "intake" | "saved" | "suggestion" | "manual";
  formId: number | string | null;
  form: FlowOpsForm;
  result: IntakeResponse | null;
  tracked: TrackedIssue[];
  version: number;
  banner: Banner | null;
  busy: boolean;
}

type View =
  | { kind: "home" }
  | { kind: "processing"; label: string; started: number }
  | { kind: "failed"; detail: string; retry: () => void }
  | { kind: "editor" }
  | { kind: "done"; result: SubmitResponse; session: Session };

const COPY: Record<DocType, { intro: string; sample: string }> = {
  quotation: {
    intro: "Upload what the customer sent, paste it, or pick an email: FlowOps fills in the quotation for you to check.",
    sample: "Hello, please send us an offer for 20 kg mango, 15 kg kiwi and 10 kg passion fruit. Valid for 30 days.\n\nPartner & Co",
  },
  sales_order: {
    intro: "Upload the customer's order, paste it, or pick an email: FlowOps fills in the sales order for you to check.",
    sample: "Order TRG-2026-077\nPlease deliver 30 kg mango and 15 kg pineapple by Friday.\n\nТРИГЛАВ ОСИГУРУВАЊЕ АД Скопје",
  },
  purchase_order: {
    intro: "Upload the supplier's offer or your order list, paste it, or pick an email: FlowOps fills in the purchase order for you to check.",
    sample: "Order to PackBack: 50 kg mango at 380 MKD/kg and 20 kg pineapple at 210 MKD/kg.",
  },
};

let sessionKey = 0;
const today = () => new Date().toISOString().slice(0, 10);

function sessionFrom(result: IntakeResponse, origin: Session["origin"], title: string): Session {
  const form = withTotals(result.form);
  return {
    key: ++sessionKey,
    title,
    origin,
    formId: origin === "suggestion" ? null : result.formId,
    form,
    result,
    tracked: trackIssues(result.issues, result.problems, form, 0),
    version: 0,
    banner: null,
    busy: false,
  };
}

export function FlowOpsWorkspace({
  docType,
  live,
  company,
  docs,
  defaultId,
  docKind,
}: {
  docType: DocType;
  live: boolean; // FLOWOPS_BASE_URL is set
  company: CompanyHeader;
  docs: InvoiceSummary[];
  defaultId: string | null;
  docKind: DocKind;
}) {
  const router = useRouter();
  const meta = DOC_TYPES[docType];
  const copy = COPY[docType];
  const [view, setView] = useState<View>({ kind: "home" });
  const [stack, setStack] = useState<Session[]>([]);
  const [input, setInput] = useState<"none" | "text" | "voice">("none");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [lookupsLoading, setLookupsLoading] = useState(false);
  const [savedKey, setSavedKey] = useState(0);
  const [selected, setSelected] = useState<string | null>(defaultId);
  const [detail, setDetail] = useState<InvoiceDetail | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const submitRef = useRef<() => void>(() => {});
  const current = stack.at(-1);

  // ---- lookups for the dropdowns (GET /flowops/lookups) ----
  const loadLookups = useCallback(async () => {
    setLookupsLoading(true);
    try {
      const { status, data } = await callFlowOps<Lookups & { error?: string }>("lookups");
      if (status !== 200) throw new Error(messageOf(data, "Could not load customers and products."));
      setLookups(data);
    } catch (e) {
      toast.error("Could not load customers and products", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setLookupsLoading(false);
    }
  }, []);
  const needLookups = view.kind === "editor" && !lookups && !lookupsLoading;
  useEffect(() => {
    // load the dropdown lists once an editor opens
    if (needLookups) loadLookups();
  }, [needLookups, loadLookups]);

  // ---- the Numera document shown next to the list ----
  useEffect(() => {
    if (!selected) return;
    let alive = true;
    fetch(`/api/numera/invoices/${selected}?kind=${docKind}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setDetail(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [selected, docKind]);

  // ---- editor state helpers ----
  const updateTop = (fn: (s: Session) => Session) => setStack((st) => (st.length ? [...st.slice(0, -1), fn(st[st.length - 1])] : st));
  const open = (s: Session) => {
    setStack((st) => (s.origin === "suggestion" ? [...st, s] : [s]));
    setView({ kind: "editor" });
    setError(null);
  };
  const goHome = () => {
    setStack([]);
    setView({ kind: "home" });
    setInput("none");
    setText("");
    setSavedKey((k) => k + 1);
  };
  const back = () => {
    if (stack.length > 1) {
      setStack((st) => st.slice(0, -1));
      setView({ kind: "editor" });
    } else goHome();
  };

  // ---- intake / fill from email: 10–40 s of AI reading ----
  async function runAi(label: string, call: (signal: AbortSignal) => Promise<{ status: number; data: IntakeResponse }>, title: string) {
    const attempt = async () => {
      setError(null);
      setView({ kind: "processing", label, started: Date.now() });
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const { status, data } = await call(ctrl.signal);
        if (status !== 200 || !data?.form) {
          setError(messageOf(data, "FlowOps could not read it."));
          setView({ kind: "home" });
          return;
        }
        open(sessionFrom(data, "intake", title));
        setSavedKey((k) => k + 1);
      } catch (e) {
        if (isAbort(e) && ctrl.signal.aborted) return setView({ kind: "home" });
        setView({ kind: "failed", detail: e instanceof FlowOpsDown ? e.message : "Unexpected error.", retry: attempt });
      }
    };
    await attempt();
  }

  function intakeFile(file?: File | null, extraText?: string) {
    if (!file) return;
    if (!isAcceptedFile(file.name)) {
      setError("Use a PDF, photo (JPG/PNG/WEBP), Excel/CSV, text/email file (TXT/EML) or a call recording (MP3/M4A/WAV/OGG/WEBM).");
      return;
    }
    runAi(
      `Reading ${file.name}`,
      (signal) => {
        const fd = new FormData();
        fd.append("file", file, file.name);
        if (extraText) fd.append("text", extraText);
        fd.append("docType", docType);
        fd.append("source", "upload");
        return callFlowOps<IntakeResponse>("intake", { body: fd, timeoutMs: AI_TIMEOUT, signal });
      },
      `New ${meta.noun} from ${file.name}`,
    );
  }

  function intakeText(value: string) {
    runAi(
      "Reading the text",
      (signal) => callFlowOps<IntakeResponse>("intake", { json: { docType, text: value, source: "upload" }, timeoutMs: AI_TIMEOUT, signal }),
      `New ${meta.noun} from pasted text`,
    );
  }

  function fillFromEmail(email: InboxEmail) {
    setEmailOpen(false);
    runAi(
      `Reading “${email.subject || email.fromAddress}”`,
      (signal) => callFlowOps<IntakeResponse>("emails/fill", { json: { messageId: email.messageId, docType }, timeoutMs: AI_TIMEOUT, signal }),
      `New ${meta.noun} from ${email.fromAddress}`,
    );
  }

  function openSaved(f: SavedForm) {
    open(sessionFrom({ ...f.result, formId: f.formId }, "saved", `Form #${f.formId} · ${f.partyName ?? "unknown party"}`));
  }

  function openSuggestion(s: PurchaseOrderSuggestion) {
    const result: IntakeResponse = { formId: null, ok: true, docType: "purchase_order", form: s.form, warnings: [], issues: [], cheaperOptions: [], purchaseOrderSuggestions: [] };
    open(sessionFrom(result, "suggestion", `Purchase order to ${s.supplier.name}`));
  }

  function startManual() {
    const form: FlowOpsForm = {
      docType,
      docTypeLabel: meta.label,
      party: { kind: meta.partyKind, id: null, name: null, nameOnDocument: null, matched: false },
      documentNumberOnDocument: "",
      documentDate: today(),
      validUntil: docType === "quotation" ? new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10) : null,
      requestedDeliveryDate: null,
      currency: "MKD",
      pricesIncludeTax: false,
      comment: "",
      lines: [emptyLine(1)],
    };
    const s = sessionFrom({ formId: null, ok: true, docType, form, issues: [], warnings: [] }, "manual", `New ${meta.noun}`);
    open(s);
  }

  // ---- submit (POST /flowops/submit) ----
  async function submit() {
    const s = stack.at(-1);
    if (!s) return;
    // number lines 1..n so Numera's answer points at the right row; issues follow their lines
    const renumbered = renumber(withTotals(s.form));
    const map = new Map(s.form.lines.map((l, i) => [l.lineNo, i + 1]));
    const tracked = s.tracked.flatMap((t) => {
      if (t.target.kind !== "line") return [t];
      const lineNo = map.get(t.target.lineNo);
      return lineNo ? [{ ...t, target: { ...t.target, lineNo } }] : [];
    });
    const sent = { ...s, form: renumbered, tracked, busy: true, banner: null };
    updateTop(() => sent);
    const body = sent.formId != null ? { formId: sent.formId, form: renumbered } : { form: renumbered };

    try {
      const { status, data } = await callFlowOps<SubmitResponse>("submit", { json: body, timeoutMs: 60_000 });
      if (status === 200 && data.ok) {
        updateTop((x) => ({ ...x, busy: false }));
        if (s.origin === "suggestion") recordCheaperOrder(sent.form, data);
        setView({ kind: "done", result: data, session: sent });
        toast.success(data.numera?.number ? `Draft ${data.numera.number} created in Numera` : "Draft created", { description: "Open Numera to confirm it." });
        setSavedKey((k) => k + 1);
        return;
      }
      const err = typeof data.error === "object" ? data.error : undefined;
      const lines = [...(data.problems ?? []), ...(err?.details ?? []), ...(typeof data.error === "string" ? [data.error] : [])];
      toast.error(status === 200 ? "Numera did not accept it" : "Fix the marked fields first", { description: data.message ?? lines[0] });
      updateTop((x) => ({
        ...x,
        busy: false,
        banner: { title: data.message ?? (status === 200 ? "Numera did not accept it." : "Fix these before submitting."), lines },
        // the newest answer replaces earlier Numera messages for the same cell (no duplicates piling up)
        tracked: (() => {
          const fresh = trackIssues(data.issues, undefined, x.form, x.version);
          const msgs = new Set(fresh.map((t) => t.issue.message));
          return [...x.tracked.filter((t) => !msgs.has(t.issue.message)), ...fresh];
        })(),
      }));
    } catch (e) {
      updateTop((x) => ({
        ...x,
        busy: false,
        banner: { title: "Something went wrong, please try again", lines: e instanceof FlowOpsDown ? [e.message] : [], retry: () => submitRef.current() },
      }));
    }
  }

  /** After a cheaper-supplier order is created from a form, update that form (on screen and in n8n):
   *  - purchase order: the products are bought from the cheaper supplier now, so their rows are removed;
   *  - quotation / sales order: the customer still wants them, so the rows stay, marked "Ordered from …".
   *  Either way their cheaper-supplier badges and the suggestion card go away. */
  function recordCheaperOrder(ordered: FlowOpsForm, created: SubmitResponse) {
    if (stack.length < 2) return;
    const parent = stack[stack.length - 2];
    const supplierId = ordered.party?.id;
    const codes = new Set(ordered.lines.map((l) => l.itemCode).filter(Boolean));
    const offers = parent.result?.cheaperOptions ?? [];
    const hit = offers.filter((o) => o.cheaperSupplier.id === supplierId && codes.has(o.itemCode));
    if (!hit.length) return;
    const gone = new Set(hit.map((o) => o.lineNo));
    const removeRows = parent.form.docType === "purchase_order";
    const names = hit.map((o) => o.itemName).join(", ");
    const numeraNumber = created.numera?.number ?? null;
    const result = parent.result && {
      ...parent.result,
      cheaperOptions: offers.filter((o) => !gone.has(o.lineNo)),
      purchaseOrderSuggestions: (parent.result.purchaseOrderSuggestions ?? []).filter((p) => p.supplier.id !== supplierId),
      orderedFromCheaper: [
        ...(parent.result.orderedFromCheaper ?? []),
        ...hit.map((o) => ({ lineNo: o.lineNo, itemCode: o.itemCode, itemName: o.itemName, quantity: o.quantity, unit: o.unit, supplier: { id: o.cheaperSupplier.id, name: o.cheaperSupplier.name }, priceMkd: o.cheaperSupplier.priceMkd, removedFromForm: removeRows, numeraNumber })),
      ],
    };
    const lines = removeRows ? parent.form.lines.filter((l) => !gone.has(l.lineNo)) : parent.form.lines;
    setStack((st) => st.map((x) => (x.key === parent.key ? { ...x, form: withTotals({ ...x.form, lines }), result, version: x.version + 1 } : x)));
    toast.info(removeRows ? `Removed ${names} from ${parent.title}` : `${names} marked as ordered`, {
      description: `Ordered from ${ordered.party?.name ?? "the cheaper supplier"}${numeraNumber ? ` (draft ${numeraNumber})` : ""}.`,
    });
    // the saved form in n8n too, so reopening it later doesn't bring the rows (or the offer) back
    if (parent.formId != null) {
      callFlowOps<{ ok?: boolean; error?: string }>("forms/ordered", {
        json: { parentFormId: parent.formId, form: ordered, numera: { id: created.numera?.id ?? null, number: numeraNumber } },
      })
        .then(({ data }) => {
          if (!data.ok) toast.error("The saved form could not be updated", { description: messageOf(data, "") });
          setSavedKey((k) => k + 1);
        })
        .catch(() => toast.error("The saved form could not be updated"));
    }
  }

  // Retry always sends the latest edits
  useEffect(() => {
    submitRef.current = submit;
  });

  async function dismissCurrent() {
    const s = stack.at(-1);
    if (s?.formId == null) return;
    try {
      const { status, data } = await callFlowOps<{ ok?: boolean; error?: string }>("forms/dismiss", { json: { formId: s.formId } });
      if (status !== 200 || !data.ok) throw new Error(messageOf(data, "Could not dismiss the form."));
      toast.success(`Form #${s.formId} dismissed`);
      goHome();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not dismiss the form.");
    }
  }

  function continueAsInvoice(form: FlowOpsForm) {
    const customer = lookups?.customers.find((c) => c.id === form.party.id);
    sessionStorage.setItem(
      QUOTE_TO_INVOICE_KEY,
      JSON.stringify({
        customer: { id: form.party.id ?? undefined, code: customer?.code ?? "", name: form.party.name ?? customer?.name ?? "" },
        invoiceDate: today(),
        dueDate: new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10),
        currency: form.currency === "EUR" ? "EUR" : "MKD",
        lines: form.lines.map((l) => ({ itemCode: l.itemCode ?? "", description: l.itemName ?? "", quantity: l.quantity ?? 1, unit: l.unit ?? "", unitPrice: l.unitPrice ?? 0, vatRate: l.taxRate ?? 18 })),
        confidence: 1,
        source: "text",
        warnings: [],
      }),
    );
    router.push("/sales/invoicing");
  }

  // ---- dropping a file anywhere on the page starts the intake ----
  const idle = view.kind === "home";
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
      intakeFile(e.dataTransfer?.files[0]);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intakeFile only uses setters and props
  }, [idle]);

  const tiles = [
    { id: "file", icon: Upload, title: "Upload a file", text: "PDF, photo, Excel/CSV, text or recording" },
    { id: "voice", icon: Mic, title: "Record a call", text: "Or upload an MP3/M4A/WAV" },
    { id: "text", icon: ClipboardPaste, title: "Paste text", text: "An email, a message or notes" },
    { id: "email", icon: Mail, title: "Fill from email", text: "Pick one from the orders inbox" },
  ] as const;

  function openTile(id: (typeof tiles)[number]["id"]) {
    setError(null);
    if (id === "file") fileInput.current?.click();
    else if (id === "email") setEmailOpen(true);
    else setInput(input === id ? "none" : id);
  }

  return (
    <div className="space-y-5">
      {dragging && <DropOverlay title="Drop the file" text={`FlowOps fills in the ${meta.noun} automatically`} />}
      {error && <ErrorAlert message={error} onClose={() => setError(null)} />}
      <EmailPicker open={emailOpen} onOpenChange={setEmailOpen} noun={meta.noun} onPick={fillFromEmail} />

      {view.kind === "home" && (
        <>
          <Card className="gap-0 py-0">
            <CardHeader className="border-b py-4 max-sm:flex max-sm:flex-col">
              <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                Create with FlowOps
                <ConnectionBadge live={live} />
              </CardTitle>
              <CardDescription>{copy.intro} You can also drop a file anywhere on this page.</CardDescription>
              <CardAction className="max-sm:mt-2 max-sm:self-stretch">
                <Button variant="outline" size="lg" className="max-sm:w-full" onClick={startManual}>
                  <PenLine /> Fill in manually
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="grid gap-3 py-4 sm:grid-cols-2 xl:grid-cols-4">
              {tiles.map((t) => {
                const active = input === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => openTile(t.id)}
                    aria-pressed={active}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      active ? "border-primary bg-accent" : "hover:border-primary/30 hover:bg-muted/60",
                    )}
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-primary">
                      <t.icon className="size-5" />
                    </span>
                    <span>
                      <span className="block font-medium text-foreground">{t.title}</span>
                      <span className="text-sm text-muted-foreground">{t.text}</span>
                    </span>
                  </button>
                );
              })}
            </CardContent>
            <input
              ref={fileInput}
              type="file"
              accept={INTAKE_ACCEPT}
              className="hidden"
              onChange={(e) => {
                intakeFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <input
              ref={audioInput}
              type="file"
              accept=".mp3,.m4a,.wav,.ogg,.webm,audio/*"
              className="hidden"
              onChange={(e) => {
                intakeFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />

            {input === "text" && (
              <form
                className="space-y-3 border-t p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (text.trim()) intakeText(text.trim());
                }}
              >
                <Textarea autoFocus className="min-h-40 bg-card font-mono text-[13px]" placeholder={copy.sample} value={text} onChange={(e) => setText(e.target.value)} />
                <Button size="lg" disabled={!text.trim()}>
                  Create with FlowOps <ArrowRight />
                </Button>
              </form>
            )}

            {input === "voice" && (
              <div className="border-t">
                <VoiceRecorder
                  title="Click and describe the order, or record the call"
                  hint="Say the customer or supplier, the products and quantities. Albanian, Macedonian, Serbian and English all work."
                  onDone={(audio, transcript) => {
                    const ext = audio.type.includes("ogg") ? "ogg" : audio.type.includes("mp4") ? "m4a" : "webm";
                    // the demo can't transcribe audio, so it reads the browser's live transcript instead
                    intakeFile(new File([audio], `recording.${ext}`, { type: audio.type }), live ? undefined : transcript);
                  }}
                />
                <p className="-mt-4 pb-5 text-center text-sm text-muted-foreground">
                  or{" "}
                  <Button variant="link" className="h-auto p-0" onClick={() => audioInput.current?.click()}>
                    upload a recording
                  </Button>{" "}
                  (mp3, m4a, wav, ogg, webm)
                </p>
              </div>
            )}
          </Card>

          <SavedForms docType={docType} noun={meta.noun} refreshKey={savedKey} onOpen={openSaved} />

          <div className="grid items-start gap-5 xl:grid-cols-[360px_1fr]">
            <DocumentList docs={docs} selected={selected} onSelect={setSelected} noun={`${meta.noun}s`} showValidUntil={docType === "quotation"} />
            {detail ? (
              <InvoiceDocument kind={docKind} invoice={detail} company={company} />
            ) : (
              <DocumentSkeleton empty={selected ? undefined : `No ${meta.noun}s in Numera yet. Create one above.`} />
            )}
          </div>
        </>
      )}

      {view.kind === "processing" && (
        <Processing
          label={view.label}
          started={view.started}
          partyNoun={meta.partyKind}
          onCancel={() => {
            abortRef.current?.abort();
            setView({ kind: "home" });
          }}
        />
      )}

      {view.kind === "failed" && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="font-semibold text-foreground">Something went wrong, please try again</p>
            <p className="max-w-md text-sm text-muted-foreground">{view.detail} Your file or text is kept, so Retry sends it again.</p>
            <div className="mt-2 flex gap-2">
              <Button variant="outline" onClick={goHome}>
                Back
              </Button>
              <Button onClick={view.retry}>
                <RotateCw /> Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {view.kind === "editor" && current && (
        <FormEditor
          key={current.key}
          title={current.title}
          subtitle={current.result?.source ? `Source: ${current.result.source}` : current.origin === "suggestion" ? "A ready purchase order for the cheaper supplier. Nothing is created until you submit it." : undefined}
          form={current.form}
          onChange={(form) => updateTop((s) => ({ ...s, form: withTotals(form), version: s.version + 1 }))}
          lookups={lookups}
          lookupsLoading={lookupsLoading}
          onReloadLookups={loadLookups}
          tracked={current.tracked}
          version={current.version}
          warnings={current.result?.warnings ?? []}
          cheaper={current.result?.cheaperOptions ?? []}
          ordered={current.result?.orderedFromCheaper ?? []}
          suggestions={current.origin === "suggestion" ? [] : (current.result?.purchaseOrderSuggestions ?? [])}
          onOpenSuggestion={openSuggestion}
          banner={current.banner}
          busy={current.busy}
          demo={!live}
          backLabel={stack.length > 1 ? `Back to ${stack[stack.length - 2].title}` : `Back to ${meta.noun}s`}
          onBack={back}
          onDismiss={current.formId != null && current.origin !== "suggestion" ? dismissCurrent : undefined}
          onSubmit={submit}
        />
      )}

      {view.kind === "done" && (
        <SubmitResult
          result={view.result}
          form={view.session.form}
          demo={!live}
          backTo={stack.length > 1 ? stack[stack.length - 2].title : null}
          onBack={back}
          onDone={goHome}
          onInvoice={view.session.form.docType !== "purchase_order" ? () => continueAsInvoice(view.session.form) : undefined}
        />
      )}
    </div>
  );
}

function ConnectionBadge({ live }: { live: boolean }) {
  const badge = (
    <Badge className={cn("gap-1.5 border-transparent", live ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>
      <span className={cn("size-1.5 rounded-full", live ? "bg-emerald-500" : "bg-amber-500")} />
      {live ? "Connected" : "Demo mode"}
    </Badge>
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>{badge}</TooltipTrigger>
      <TooltipContent className="max-w-xs">
        {live ? "Files and emails are read by the FlowOps n8n workflows." : "FLOWOPS_BASE_URL isn't set: a local demo matches text and sheets against your Numera data, and nothing is sent to Numera."}
      </TooltipContent>
    </Tooltip>
  );
}

function Processing({ label, started, partyNoun, onCancel }: { label: string; started: number; partyNoun: string; onCancel: () => void }) {
  const [now, setNow] = useState(started);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const secs = Math.max(0, Math.floor((now - started) / 1000));
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-accent">
          <Loader2 className="size-7 animate-spin text-primary" />
        </span>
        <div>
          <p className="font-medium text-foreground">{label}…</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Matching the {partyNoun} and products to Numera and checking supplier prices. This usually takes 10 to 40 seconds.
          </p>
        </div>
        <div className="w-full max-w-sm space-y-1.5">
          <Progress value={Math.min(95, (secs / 40) * 100)} />
          <p className="num text-xs text-muted-foreground">{secs} s</p>
        </div>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </CardContent>
    </Card>
  );
}

function SubmitResult({
  result,
  form,
  demo,
  backTo,
  onBack,
  onDone,
  onInvoice,
}: {
  result: SubmitResponse;
  form: FlowOpsForm;
  demo: boolean;
  backTo: string | null;
  onBack: () => void;
  onDone: () => void;
  onInvoice?: () => void;
}) {
  const n = result.numera;
  const cur = n?.currency ?? form.currency;
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-5">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <CheckCircle2 className="size-5 text-emerald-500" />
          {n?.number ? `Draft ${n.number} created` : "Draft created"}
          {n?.status && <Badge variant="secondary">{n.status}</Badge>}
          {demo && <Badge className="border-transparent bg-amber-50 text-amber-700">Demo</Badge>}
        </CardTitle>
        <CardDescription>{result.message ?? "Open Numera to confirm it."}</CardDescription>
      </CardHeader>
      {n && (
        <CardContent className="space-y-4 py-5">
          <p className="text-sm text-muted-foreground">
            {form.docType === "purchase_order" ? "Supplier" : "Customer"}: <span className="font-medium text-foreground">{n.party}</span>
          </p>
          {n.lines && n.lines.length > 0 && (
            <div className="overflow-x-auto rounded-lg border">
              <Table className="num">
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="pl-4">Item</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead className="text-right">VAT</TableHead>
                    <TableHead className="pr-4 text-right">Total incl. VAT</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {n.lines.map((l, i) => (
                    <TableRow key={i}>
                      <TableCell className="pl-4">
                        {l.item} <span className="text-muted-foreground">{l.code}</span>
                      </TableCell>
                      <TableCell className="text-right">
                        {l.quantity} {l.unit}
                      </TableCell>
                      <TableCell className="text-right">{fmtMoney(l.unitPrice, cur)}</TableCell>
                      <TableCell className="text-right">{l.taxRate}%</TableCell>
                      <TableCell className="pr-4 text-right">{fmtMoney(l.amountInclTax, cur)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <dl className="num ml-auto w-full max-w-xs space-y-1.5 rounded-lg bg-muted/40 p-4 text-sm">
            <div className="flex justify-between text-muted-foreground">
              <dt>Without VAT</dt>
              <dd className="text-foreground">{fmtMoney(n.totals.amountExclTax, cur)}</dd>
            </div>
            <div className="flex justify-between border-t pt-1.5 text-base font-semibold text-foreground">
              <dt>Total (Numera)</dt>
              <dd>{fmtMoney(n.totals.amountInclTax, cur)}</dd>
            </div>
          </dl>
        </CardContent>
      )}
      <CardFooter className="flex flex-wrap justify-end gap-2 border-t py-4 max-sm:[&>button]:w-full">
        {backTo && (
          <Button variant="outline" size="lg" onClick={onBack}>
            Back to {backTo}
          </Button>
        )}
        <Button variant={onInvoice ? "outline" : "default"} size="lg" onClick={onDone}>
          Done
        </Button>
        {onInvoice && (
          <Button size="lg" onClick={onInvoice}>
            Continue to invoice <ArrowRight />
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
