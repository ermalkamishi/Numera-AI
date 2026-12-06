"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check, Info, Loader2, Lock, Plus, Trash2, X } from "lucide-react";
import type { ApiMeta, DraftInvoice, InvoiceLine } from "@/lib/types";
import { ModeBadge } from "@/components/PageHeader";
import { Combobox } from "@/components/Combobox";
import { fmtMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const VAT_RATES = [18, 10, 5, 0];

interface Master {
  customers: { id: string; code: string; name: string; city?: string; taxId?: string }[];
  items: { code: string; name: string; unit: string; price: number; vatRate: number }[];
}

export function DraftEditor({
  initial,
  meta,
  busy,
  onApprove,
  onReject,
  kind = "invoice",
}: {
  initial: DraftInvoice;
  meta: ApiMeta;
  busy: boolean;
  onApprove: (draft: DraftInvoice) => void;
  onReject: () => void;
  kind?: "invoice" | "quotation";
}) {
  const L =
    kind === "quotation"
      ? { title: "Draft quotation", date: "Quotation date", due: "Valid until", approve: "Create quotation" }
      : { title: "Draft invoice", date: "Invoice date", due: "Due date", approve: "Approve & create draft" };
  const [draft, setDraft] = useState(initial);
  const locked = Boolean(meta.pricesLocked);
  const [master, setMaster] = useState<Master | null>(null);

  // Real customers and items from Numera for the pickers (empty when Numera isn't synced).
  useEffect(() => {
    let alive = true;
    fetch("/api/numera/master")
      .then((r) => r.json())
      .then((m: Master) => alive && m.customers?.length && setMaster(m))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const setLine = (i: number, patch: Partial<InvoiceLine>) =>
    setDraft((d) => ({ ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));

  function pickItem(i: number, code: string) {
    const item = master?.items.find((it) => it.code === code);
    if (!item) return;
    setLine(i, {
      itemCode: item.code,
      description: item.name,
      unit: item.unit,
      ...(locked || !draft.lines[i].unitPrice ? { unitPrice: item.price, vatRate: item.vatRate } : {}),
    });
  }

  function addLine() {
    const first = master?.items[0];
    setDraft({
      ...draft,
      lines: [
        ...draft.lines,
        first
          ? { itemCode: first.code, description: first.name, quantity: 1, unit: first.unit, unitPrice: first.price, vatRate: first.vatRate }
          : { itemCode: "", description: "New item", quantity: 1, unit: "pc", unitPrice: 0, vatRate: 18 },
      ],
    });
  }

  const net = draft.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const vatByRate = VAT_RATES.map((r) => ({
    rate: r,
    amount: draft.lines.filter((l) => l.vatRate === r).reduce((s, l) => s + (l.quantity * l.unitPrice * r) / 100, 0),
  })).filter((v) => v.amount > 0);
  const vat = vatByRate.reduce((s, v) => s + v.amount, 0);

  const customerOptions = (master?.customers ?? []).map((c) => ({ value: c.id, label: c.name, hint: c.city, keywords: [c.code] }));
  const itemOptions = (master?.items ?? []).map((it) => ({
    value: it.code,
    label: it.name,
    hint: it.price ? fmtMoney(it.price) : it.code,
    keywords: [it.code],
  }));
  const customerValue = draft.customer.id ?? master?.customers.find((c) => c.code && c.code === draft.customer.code)?.id ?? "";
  const confidence = Math.round(draft.confidence * 100);

  const lockedHint = (node: React.ReactElement) =>
    locked ? (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-block">{node}</span>
        </TooltipTrigger>
        <TooltipContent>Set by Numera&apos;s price list</TooltipContent>
      </Tooltip>
    ) : (
      node
    );

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <CardTitle className="flex items-center gap-2 text-base">
            {L.title}
            <Badge variant="secondary" className="font-normal">
              from {draft.source.toUpperCase()}
            </Badge>
          </CardTitle>
          <CardAction>
            <ModeBadge mode={meta.mode} note={meta.note} />
          </CardAction>
        </CardHeader>

        <CardContent className="grid gap-4 py-5 md:grid-cols-2 lg:grid-cols-4">
          <div className="grid gap-1.5 md:col-span-2">
            <Label>Customer</Label>
            {master ? (
              <Combobox
                options={customerOptions}
                value={customerValue}
                onChange={(id) => {
                  const c = master.customers.find((x) => x.id === id);
                  if (c) setDraft({ ...draft, customer: { id: c.id, code: c.code, name: c.name, city: c.city, taxId: c.taxId } });
                }}
                searchPlaceholder="Search customers…"
                invalidLabel={customerValue ? undefined : `${draft.customer.name || "Unknown"} (not found in Numera)`}
              />
            ) : (
              <Input value={draft.customer.name} onChange={(e) => setDraft({ ...draft, customer: { ...draft.customer, name: e.target.value } })} />
            )}
            <span className="text-xs text-muted-foreground">
              {[draft.customer.code, draft.customer.city].filter(Boolean).join(" · ") || " "}
            </span>
          </div>
          <div className="grid content-start gap-1.5">
            <Label htmlFor="doc-date">{L.date}</Label>
            <Input id="doc-date" type="date" value={draft.invoiceDate} onChange={(e) => setDraft({ ...draft, invoiceDate: e.target.value })} />
          </div>
          <div className="grid content-start gap-1.5">
            <Label htmlFor="due-date">{L.due}</Label>
            <Input id="due-date" type="date" value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
          </div>
        </CardContent>

        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="pl-5">Item</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead className="text-right">
                <span className="inline-flex items-center gap-1">
                  {locked && <Lock className="size-3" />} Unit price
                </span>
              </TableHead>
              <TableHead>VAT</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {draft.lines.map((l, i) => {
              const known = master?.items.some((it) => it.code === l.itemCode);
              return (
                <TableRow key={i}>
                  <TableCell className="min-w-64 pl-5">
                    {master ? (
                      <Combobox
                        options={itemOptions}
                        value={known ? l.itemCode : ""}
                        onChange={(code) => pickItem(i, code)}
                        searchPlaceholder="Search items…"
                        invalidLabel={known ? undefined : `${l.description || "Choose an item"} (not in Numera)`}
                      />
                    ) : (
                      <Input value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
                    )}
                    <span className="mt-0.5 block text-xs text-muted-foreground">{l.itemCode}</span>
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min={0}
                      className="num ml-auto w-20 text-right"
                      value={l.quantity}
                      onChange={(e) => setLine(i, { quantity: Number(e.target.value) })}
                    />
                  </TableCell>
                  <TableCell className="text-muted-foreground">{l.unit}</TableCell>
                  <TableCell className="text-right">
                    {lockedHint(
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        disabled={locked}
                        className="num w-28 text-right"
                        value={l.unitPrice}
                        onChange={(e) => setLine(i, { unitPrice: Number(e.target.value) })}
                      />,
                    )}
                  </TableCell>
                  <TableCell>
                    {lockedHint(
                      <Select value={String(l.vatRate)} onValueChange={(v) => setLine(i, { vatRate: Number(v) })} disabled={locked}>
                        <SelectTrigger className="w-20">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {VAT_RATES.map((r) => (
                            <SelectItem key={r} value={String(r)}>
                              {r}%
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>,
                    )}
                  </TableCell>
                  <TableCell className="num text-right font-medium">{fmtMoney(l.quantity * l.unitPrice, draft.currency)}</TableCell>
                  <TableCell className="pr-3">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label="Remove line"
                      onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, j) => j !== i) })}
                    >
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <div className="border-t px-4 py-2.5">
          <Button variant="ghost" className="text-primary hover:text-primary" onClick={addLine}>
            <Plus /> Add line
          </Button>
        </div>
      </Card>

      <div className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Totals</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {locked && (
              <Alert>
                <Info />
                <AlertDescription className="text-xs">
                  Prices and VAT come from Numera&apos;s price list. Numera recalculates the final amounts when the draft is created.
                </AlertDescription>
              </Alert>
            )}
            <dl className="num space-y-2">
              <Row label="Net amount" value={fmtMoney(net, draft.currency)} />
              {vatByRate.map((v) => (
                <Row key={v.rate} label={`VAT ${v.rate}%`} value={fmtMoney(v.amount, draft.currency)} />
              ))}
              <Separator />
              <Row label="Total including tax" value={fmtMoney(net + vat, draft.currency)} strong />
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">AI confidence</CardTitle>
            <CardAction className="num font-medium">{confidence}%</CardAction>
          </CardHeader>
          <CardContent className="space-y-3">
            <Progress
              value={confidence}
              className={cn(
                "h-2",
                confidence >= 85
                  ? "*:data-[slot=progress-indicator]:bg-emerald-500"
                  : confidence >= 60
                    ? "*:data-[slot=progress-indicator]:bg-amber-500"
                    : "*:data-[slot=progress-indicator]:bg-red-500",
              )}
            />
            {draft.warnings?.map((w) => (
              <Alert key={w} className="border-amber-200 bg-amber-50 text-amber-800">
                <AlertTriangle />
                <AlertDescription className="text-amber-800">{w}</AlertDescription>
              </Alert>
            ))}
          </CardContent>
        </Card>

        <div className="flex gap-3">
          <Button size="lg" className="flex-1" disabled={busy || draft.lines.length === 0} onClick={() => onApprove(draft)}>
            {busy ? <Loader2 className="animate-spin" /> : <Check />}
            {L.approve}
          </Button>
          <Button size="lg" variant="outline" disabled={busy} onClick={onReject}>
            <X /> Discard
          </Button>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between", strong ? "font-semibold text-foreground" : "text-muted-foreground")}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
