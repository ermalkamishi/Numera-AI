import { mockDraftInvoice } from "@/lib/mock";
import { N8N, callWebhook } from "@/lib/n8n";
import { isNumeraConfigured } from "@/lib/numera";
import { liveSampleDraft } from "@/lib/liveSample";
import { alignDraftWithNumera } from "@/lib/alignDraft";
import type { ApiMeta, DraftInvoice } from "@/lib/types";

const MAX_BYTES = 15 * 1024 * 1024;

// Receives a PDF ("file"), an audio recording ("audio") or typed text ("text")
// and returns a DraftInvoice extracted by the n8n AI workflow.
export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("file");
  const audio = form.get("audio");
  const text = form.get("text");

  const upload = file instanceof File ? file : audio instanceof File ? audio : null;
  if (!upload && !(typeof text === "string" && text.trim())) {
    return Response.json({ error: "Send a PDF, an audio recording or text." }, { status: 400 });
  }
  if (upload && upload.size > MAX_BYTES) {
    return Response.json({ error: "File is larger than 15 MB." }, { status: 413 });
  }
  if (file instanceof File && file.type && file.type !== "application/pdf") {
    return Response.json({ error: "Only PDF files are supported." }, { status: 415 });
  }

  const source: DraftInvoice["source"] = file instanceof File ? "pdf" : audio instanceof File ? "voice" : "text";

  if (N8N.invoice) {
    try {
      const out = new FormData();
      out.set("source", source);
      if (upload) out.set(source === "pdf" ? "file" : "audio", upload, upload.name);
      if (typeof text === "string") out.set("text", text);
      let draft = await callWebhook<DraftInvoice>(N8N.invoice, out);
      let pricesLocked = false;
      if (isNumeraConfigured()) ({ draft, pricesLocked } = await alignDraftWithNumera(draft));
      return Response.json({ draft, meta: { mode: "live", pricesLocked } satisfies ApiMeta });
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "n8n workflow failed" },
        { status: 502 },
      );
    }
  }

  // No n8n yet: simulate AI processing time and return a sample draft.
  await new Promise((r) => setTimeout(r, 1800));
  const hint = upload?.name ?? (typeof text === "string" ? text.slice(0, 80) : undefined);
  const note = "N8N_INVOICE_WEBHOOK_URL not set — showing a sample draft.";

  if (isNumeraConfigured()) {
    try {
      const { draft, pricesLocked } = await alignDraftWithNumera(await liveSampleDraft(source, hint));
      return Response.json({ draft, meta: { mode: "live", note, pricesLocked } satisfies ApiMeta });
    } catch {
      // fall through to the offline sample
    }
  }
  return Response.json({ draft: mockDraftInvoice(source, hint), meta: { mode: "mock", note } satisfies ApiMeta });
}
