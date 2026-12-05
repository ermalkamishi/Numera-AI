import { readSheet } from "read-excel-file/node";
import { N8N, callWebhook } from "@/lib/n8n";
import { isNumeraConfigured } from "@/lib/numera";
import { alignDraftWithNumera } from "@/lib/alignDraft";
import { liveSampleDraft } from "@/lib/liveSample";
import { mockDraftInvoice } from "@/lib/mock";
import { draftFromRows, draftFromText, parseCsv } from "@/lib/quoteParse";
import type { ApiMeta, DraftInvoice } from "@/lib/types";

const MAX_BYTES = 20 * 1024 * 1024;
type Source = "pdf" | "spreadsheet" | "email" | "voice";

// Quotation automation: a PDF, an Excel/CSV sheet, an email text or a voice recording in,
// a quotation draft out. Order: n8n workflow → local matching (sheets, text) → sample draft.
export async function POST(request: Request) {
  const form = await request.formData();
  const source = String(form.get("source") ?? "") as Source;
  const file = form.get("file");
  const text = typeof form.get("text") === "string" ? String(form.get("text")).trim() : "";
  const upload = file instanceof File ? file : null;

  if (!["pdf", "spreadsheet", "email", "voice"].includes(source)) {
    return Response.json({ error: "Unknown source." }, { status: 400 });
  }
  if (!upload && !text) return Response.json({ error: "Nothing to read: add a file or text." }, { status: 400 });
  if (upload && upload.size > MAX_BYTES) return Response.json({ error: "File is larger than 20 MB." }, { status: 413 });

  let draft: DraftInvoice;
  let meta: ApiMeta;
  try {
    if (N8N.quotation) {
      const out = new FormData();
      out.set("source", source);
      if (upload) out.set("file", upload, upload.name);
      if (text) out.set("text", text);
      draft = await callWebhook<DraftInvoice>(N8N.quotation, out);
      meta = { mode: "live", note: "Prepared by the n8n workflow." };
    } else {
      ({ draft, meta } = await localDraft(source, upload, text));
    }
    let pricesLocked = false;
    if (isNumeraConfigured()) ({ draft, pricesLocked } = await alignDraftWithNumera(draft));
    return Response.json({ draft, meta: { ...meta, pricesLocked } });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Could not read the input." }, { status: 422 });
  }
}

async function localDraft(source: Source, upload: File | null, text: string): Promise<{ draft: DraftInvoice; meta: ApiMeta }> {
  const note = "n8n quotation workflow not connected yet: matched locally against Numera items and customers.";
  if (source === "spreadsheet" && upload) {
    const buf = Buffer.from(await upload.arrayBuffer());
    const isCsv = /\.(csv|txt)$/i.test(upload.name) || upload.type === "text/csv";
    const rows = isCsv ? parseCsv(buf.toString("utf8")) : ((await readSheet(buf)) as unknown[][]);
    return { draft: await draftFromRows(rows, upload.name), meta: { mode: "live", note } };
  }
  if ((source === "email" || source === "voice") && text) {
    // voice: the browser's live transcript until ElevenLabs transcription is connected
    return { draft: await draftFromText(text, source), meta: { mode: "live", note } };
  }
  // PDF, or a voice file without transcript: needs the AI workflow — show a sample draft.
  await new Promise((r) => setTimeout(r, 1200));
  const why = source === "pdf" ? "Reading PDFs" : "Transcribing recordings";
  const sample = isNumeraConfigured()
    ? await liveSampleDraft(source === "pdf" ? "pdf" : "voice", upload?.name)
    : mockDraftInvoice(source === "pdf" ? "pdf" : "voice", upload?.name);
  const workflow = source === "pdf" ? "the n8n AI workflow" : "ElevenLabs transcription";
  sample.warnings = [`${why} needs ${workflow}, which isn't connected yet — this is a sample draft with real Numera items.`];
  return { draft: sample, meta: { mode: isNumeraConfigured() ? "live" : "mock", note: "Sample draft." } };
}
