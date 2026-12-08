"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, FileCheck2, Inbox, RefreshCw } from "lucide-react";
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

function money(n: number | null | undefined, currency = "MKD") {
  if (n == null || Number.isNaN(Number(n))) return "—";
  return `${Number(n).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

/**
 * The FlowOps forms for this page (GET /flowops/forms):
 * - "Waiting for review": pending forms, plus forms whose last submit Numera refused (status failed), with Open and Dismiss.
 * - "Sent to Numera": forms that became a draft in Numera, with the Numera number, total and the lines Numera created.
 */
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
  const [showSent, setShowSent] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { status, data } = await callFlowOps<{ forms?: SavedForm[] }>("forms?limit=200");
      if (status === 200) setForms((data.forms ?? []).filter((f) => f.docType === docType));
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

  const waiting = forms.filter((f) => (f.status === "pending" || f.status === "failed") && f.result?.form);
  const sent = forms
    .filter((f) => f.status === "submitted" && (f.numeraNumber || f.submitResult?.numera))
    .sort((a, b) => ((b.updatedAt ?? b.createdAt) > (a.updatedAt ?? a.createdAt) ? 1 : -1));

  if (!waiting.length && !sent.length) return null;
  return (
    <div className="space-y-5">
      {waiting.length > 0 && (
        <Card className="gap-0 py-0">
          <CardHeader className="border-b py-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <Inbox className="size-4 text-primary" /> Waiting for review
              <Badge variant="secondary" className="num">
                {waiting.length}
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
              {waiting.map((f) => {
                const refused = f.status === "failed";
                const needsFixes = !refused && f.result.ok === false;
                return (
                  <li key={f.formId} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3 text-sm last:border-b-0 sm:px-6">
                    <span className="num w-12 text-muted-foreground">#{f.formId}</span>
                    <span className="min-w-0 flex-1 max-sm:basis-[calc(100%-3.75rem)]">
                      <span className="block truncate font-medium text-foreground">{f.partyName || "Unknown party"}</span>
                      <span className="block truncate text-muted-foreground">
                        {f.source} · {ago(f.updatedAt ?? f.createdAt)}
                      </span>
                    </span>
                    {refused && <Badge className="border-transparent bg-red-50 text-red-700">Numera refused it</Badge>}
                    {needsFixes && <Badge className="border-transparent bg-red-50 text-red-700">Needs fixes</Badge>}
                    {f.hasCheaperOption && <Badge className="border-transparent bg-emerald-50 text-emerald-700">Cheaper supplier</Badge>}
                    <Button variant="ghost" size="sm" className={cn("text-muted-foreground max-sm:ml-auto", confirming === String(f.formId) && "text-destructive")} onClick={() => dismiss(f)}>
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
      )}

      {sent.length > 0 && (
        <Card className="gap-0 py-0">
          <CardHeader className={cn("py-4", showSent && "border-b")}>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileCheck2 className="size-4 text-emerald-600" /> Sent to Numera
              <Badge variant="secondary" className="num">
                {sent.length}
              </Badge>
            </CardTitle>
            <CardDescription>Drafts FlowOps created in Numera from this page. Numera keeps them as drafts until someone confirms them there.</CardDescription>
            <CardAction className="flex items-center gap-1">
              {showSent && (
                <Button variant="ghost" size="icon" onClick={load} disabled={loading} aria-label="Refresh">
                  <RefreshCw className={cn(loading && "animate-spin")} />
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => setShowSent((v) => !v)} aria-expanded={showSent}>
                {showSent ? "Hide" : "Show"}
                <ChevronDown className={cn("transition-transform", showSent && "rotate-180")} />
              </Button>
            </CardAction>
          </CardHeader>
          {showSent && (
            <CardContent className="px-0">
              <ul className="max-h-96 overflow-y-auto">
                {sent.map((f) => {
                  const key = String(f.formId);
                  const n = f.submitResult?.numera;
                  const number = f.numeraNumber ?? n?.number ?? "—";
                  const open = expanded === key;
                  const lines = n?.lines ?? [];
                  return (
                    <li key={key} className="border-b text-sm last:border-b-0">
                      <button
                        type="button"
                        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-muted/50 sm:px-6"
                        onClick={() => setExpanded(open ? null : key)}
                        aria-expanded={open}
                      >
                        <span className="num w-24 font-medium text-foreground">{number}</span>
                        <span className="min-w-0 flex-1 max-sm:order-last max-sm:basis-full">
                          <span className="block truncate font-medium text-foreground">{n?.party || f.partyName || "Unknown party"}</span>
                          <span className="block truncate text-muted-foreground">
                            Form #{f.formId} · {f.source} · sent {ago(f.updatedAt ?? f.createdAt)}
                          </span>
                        </span>
                        <Badge className="border-transparent bg-amber-50 text-amber-700">{n?.status === "DRAFT" || !n?.status ? "Draft" : n.status}</Badge>
                        <span className="num text-right font-medium text-foreground max-sm:ml-auto sm:w-36">{money(n?.totals?.amountInclTax, n?.currency)}</span>
                        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
                      </button>
                      {open && (
                        <div className="overflow-x-auto px-4 pb-4 sm:px-6">
                          {lines.length ? (
                            <table className="w-full min-w-[480px] text-sm">
                              <thead className="text-left text-muted-foreground">
                                <tr>
                                  <th className="py-1 font-normal">Product</th>
                                  <th className="py-1 text-right font-normal">Quantity</th>
                                  <th className="py-1 text-right font-normal">Price</th>
                                  <th className="py-1 text-right font-normal">VAT</th>
                                  <th className="py-1 text-right font-normal">Total incl. VAT</th>
                                </tr>
                              </thead>
                              <tbody>
                                {lines.map((l, i) => (
                                  <Fragment key={`${l.code}-${i}`}>
                                    <tr className="border-t">
                                      <td className="py-1.5">
                                        {l.item} <span className="text-muted-foreground">{l.code}</span>
                                      </td>
                                      <td className="num py-1.5 text-right">
                                        {l.quantity} {l.unit}
                                      </td>
                                      <td className="num py-1.5 text-right">{money(l.unitPrice, n?.currency)}</td>
                                      <td className="num py-1.5 text-right">{l.taxRate}%</td>
                                      <td className="num py-1.5 text-right">{money(l.amountInclTax, n?.currency)}</td>
                                    </tr>
                                  </Fragment>
                                ))}
                              </tbody>
                              <tfoot>
                                <tr className="border-t font-medium">
                                  <td className="py-1.5" colSpan={4}>
                                    Total excl. VAT {money(n?.totals?.amountExclTax, n?.currency)}
                                  </td>
                                  <td className="num py-1.5 text-right">{money(n?.totals?.amountInclTax, n?.currency)}</td>
                                </tr>
                              </tfoot>
                            </table>
                          ) : (
                            <p className="text-muted-foreground">Numera did not send the lines back for this draft.</p>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}
