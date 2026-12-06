"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Inbox, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { callFlowOps, messageOf } from "@/lib/flowops/client";
import type { DocType, SavedForm } from "@/lib/flowops/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const POLL_MS = 45_000; // contract: poll every 30–60 s to pick up new emails

function ago(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** Pending forms FlowOps already filled for this page (GET /flowops/forms?status=pending), with Open and Dismiss. */
export function SavedForms({
  docType,
  noun,
  refreshKey,
  onOpen,
}: {
  docType: DocType;
  noun: string;
  refreshKey: number;
  onOpen: (form: SavedForm) => void;
}) {
  const [forms, setForms] = useState<SavedForm[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { status, data } = await callFlowOps<{ forms?: SavedForm[] }>("forms?status=pending&limit=50");
      if (status === 200) setForms((data.forms ?? []).filter((f) => f.docType === docType && f.result?.form));
    } catch {
      // the list is optional: keep what we had
    } finally {
      setLoading(false);
    }
  }, [docType]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load + polling
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    return () => clearInterval(id);
  }, [load, refreshKey]);

  async function dismiss(f: SavedForm) {
    const key = String(f.formId);
    if (confirming !== key) {
      setConfirming(key);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setConfirming(null), 3000);
      return;
    }
    setConfirming(null);
    try {
      const { status, data } = await callFlowOps<{ ok?: boolean; error?: string }>("forms/dismiss", { json: { formId: f.formId } });
      if (status !== 200 || !data.ok) throw new Error(messageOf(data, "Could not dismiss the form."));
      setForms((list) => list.filter((x) => x.formId !== f.formId));
      toast.success(`Form #${f.formId} dismissed`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not dismiss the form.");
    }
  }

  if (!forms.length) return null;
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle className="flex items-center gap-2 text-base">
          <Inbox className="size-4 text-primary" /> Waiting for review
          <Badge variant="secondary" className="num">
            {forms.length}
          </Badge>
        </CardTitle>
        <CardDescription>FlowOps filled these {noun}s from uploads and emails. Open one to check it and send it to Numera.</CardDescription>
        <CardAction>
          <Button variant="ghost" size="icon" onClick={load} disabled={loading} aria-label="Refresh">
            <RefreshCw className={cn(loading && "animate-spin")} />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">
        <ul className="max-h-72 overflow-y-auto">
          {forms.map((f) => {
            const needsFixes = f.result.ok === false;
            return (
              <li key={f.formId} className="flex flex-wrap items-center gap-3 border-b px-6 py-3 text-sm last:border-b-0">
                <span className="num w-12 text-muted-foreground">#{f.formId}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-foreground">{f.partyName || "Unknown party"}</span>
                  <span className="block truncate text-muted-foreground">
                    {f.source} · {ago(f.createdAt)}
                  </span>
                </span>
                {needsFixes && <Badge className="border-transparent bg-red-50 text-red-700">Needs fixes</Badge>}
                {f.hasCheaperOption && <Badge className="border-transparent bg-emerald-50 text-emerald-700">Cheaper supplier</Badge>}
                <Button variant="ghost" size="sm" className={cn("text-muted-foreground", confirming === String(f.formId) && "text-destructive")} onClick={() => dismiss(f)}>
                  {confirming === String(f.formId) ? "Click to confirm" : "Dismiss"}
                </Button>
                <Button size="sm" variant="outline" onClick={() => onOpen(f)}>
                  Open
                </Button>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
