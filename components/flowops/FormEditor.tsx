"use client";

import { useEffect, useRef } from "react";
import { ArrowLeft, CircleAlert, PackageCheck, Plus, RefreshCw, RotateCw, Trash2, TrendingDown, TriangleAlert } from "lucide-react";
import { fmtMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { applyItem, emptyLine, isOpen, localProblems, nextLineNo, type Target, type TrackedIssue } from "@/lib/flowops/formLogic";
import { DOC_TYPES, isPurchase, type CheaperOption, type FlowOpsForm, type FormLine, type Lookups, type OrderedFromCheaper, type PurchaseOrderSuggestion } from "@/lib/flowops/types";
import { Combobox } from "@/components/Combobox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export interface Banner {
  title: string;
  lines: string[];
  retry?: () => void;
}

const VAT_RATES = [0, 5, 10, 18];

type Msgs = { errors: string[]; warnings: string[] };
const sameTarget = (a: Target, b: Target) =>
  a.kind === b.kind && (a.kind !== "line" || (b.kind === "line" && a.lineNo === b.lineNo && (a.column === b.column || (a.column.startsWith("item") && b.column.startsWith("item")))));

export function FormEditor({
  title,
  subtitle,
  form,
  onChange,
  lookups,
  lookupsLoading,
  onReloadLookups,
  tracked,
  version,
  warnings,
  cheaper,
  ordered = [],
  suggestions,
  onOpenSuggestion,
  banner,
  busy,
  demo,
  backLabel,
  onBack,
  onDismiss,
  onSubmit,
}: {
  title: string;
  subtitle?: string;
  form: FlowOpsForm;
  onChange: (form: FlowOpsForm) => void;
  lookups: Lookups | null;
  lookupsLoading: boolean;
  onReloadLookups: () => void;
  tracked: TrackedIssue[];
  version: number;
  warnings: string[];
  cheaper: CheaperOption[];
  /** Products already ordered from a cheaper supplier (quotations / sales orders keep the line and show this). */
  ordered?: OrderedFromCheaper[];
  suggestions: PurchaseOrderSuggestion[];
  onOpenSuggestion: (s: PurchaseOrderSuggestion) => void;
  banner: Banner | null;
  busy: boolean;
  demo: boolean;
  backLabel: string;
  onBack: () => void;
  onDismiss?: () => void;
  onSubmit: () => void;
}) {
  const purchase = isPurchase(form.docType);
  const meta = DOC_TYPES[form.docType];
  const partyLabel = purchase ? "Supplier" : "Customer";
  const cur = form.currency || "MKD";

  // ---- issues: the n8n `issues` still open + what the site checks itself ----
  const open = tracked.filter((t) => isOpen(t, form, version));
  const local = localProblems(form);
  const at = (target: Target): Msgs => {
    const here = open.filter((t) => sameTarget(t.target, target));
    const uniq = (a: string[]) => [...new Set(a)]; // the same message can arrive from more than one submit
    const errors = uniq(here.filter((t) => t.issue.severity === "error").map((t) => t.issue.message));
    const own = uniq(local.filter((p) => sameTarget(p.target, target)).map((p) => p.message));
    return { errors: errors.length ? errors : own, warnings: uniq(here.filter((t) => t.issue.severity === "warning").map((t) => t.issue.message)) };
  };
  const bannerErrors = [...new Set([
    ...open.filter((t) => t.target.kind === "banner" && t.issue.severity === "error").map((t) => t.issue.message),
    ...local.filter((p) => p.target.kind === "banner" && !open.some((t) => t.issue.code === "NO_LINES")).map((p) => p.message),
  ])];
  const yellow = [...new Set([...warnings, ...open.filter((t) => t.issue.severity === "warning").map((t) => t.issue.message)])];
  // Only problems the site can check itself lock Submit (missing customer, product, quantity, price).
  // Errors from Numera stay visible on their cells, but the user can always fix them and submit again.
  const blockers = local.length;

  // a Submit error appears at the top of the form: bring it into view, wherever the user scrolled to
  const bannerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (banner) bannerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [banner]);

  // ---- edits ----
  const set = (patch: Partial<FlowOpsForm>) => onChange({ ...form, ...patch });
  const setLine = (lineNo: number, patch: Partial<FormLine>) => set({ lines: form.lines.map((l) => (l.lineNo === lineNo ? { ...l, ...patch } : l)) });
  const parties = (purchase ? lookups?.suppliers : lookups?.customers) ?? [];
  const partyOptions = parties.map((p) => ({ value: p.id, label: p.name, hint: p.code ?? undefined, keywords: [p.taxNumber ?? "", p.code ?? ""] }));
  const itemOptions = (lookups?.items ?? []).map((i) => ({ value: i.code, label: i.name, hint: i.code, keywords: [i.id] }));
  // a party/item the AI matched but the lookups don't list yet still shows by name
  const partyInvalid = form.party.id ? (form.party.name ?? undefined) : (form.party.nameOnDocument ?? undefined);
  const partyMsgs = at({ kind: "party" });
  const removeLine = (lineNo: number, i: number) => (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Remove line ${i + 1}`}
      onClick={() => set({ lines: form.lines.filter((x) => x.lineNo !== lineNo) })}
      className="text-muted-foreground hover:text-destructive"
    >
      <Trash2 />
    </Button>
  );

  return (
    <div className="space-y-5">
      <Button variant="ghost" className="-ml-2 text-muted-foreground" onClick={onBack} disabled={busy}>
        <ArrowLeft /> {backLabel}
      </Button>

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            {title}
            <Badge variant="secondary">{form.docTypeLabel ?? meta.label}</Badge>
            {demo && <Badge className="border-transparent bg-amber-50 text-amber-700">Demo</Badge>}
          </CardTitle>
          {subtitle && <CardDescription>{subtitle}</CardDescription>}
          <CardAction>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={onReloadLookups} disabled={lookupsLoading} aria-label="Reload customers, suppliers and products">
                  <RefreshCw className={cn(lookupsLoading && "animate-spin")} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Reload customers, suppliers and products from Numera</TooltipContent>
            </Tooltip>
          </CardAction>
        </CardHeader>

        <CardContent className="space-y-5 py-5">
          <div ref={bannerRef} className="scroll-mt-24" />
          {banner && (
            <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
              <CircleAlert />
              <AlertTitle>{banner.title}</AlertTitle>
              <AlertDescription>
                {banner.lines.length > 0 && (
                  <ul className="list-disc pl-4">
                    {banner.lines.map((l, i) => (
                      <li key={`b${i}-${l}`}>{l}</li>
                    ))}
                  </ul>
                )}
                {banner.retry && (
                  <Button size="sm" variant="outline" className="mt-2" onClick={banner.retry} disabled={busy}>
                    <RotateCw /> Retry
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}
          {bannerErrors.length > 0 && (
            <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
              <CircleAlert />
              <AlertTitle>Fix before submitting</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-4">
                  {bannerErrors.map((m, i) => (
                    <li key={`m${i}-${m}`}>{m}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}
          {yellow.length > 0 && (
            <Alert className="border-amber-200 bg-amber-50 text-amber-900">
              <TriangleAlert className="text-amber-600" />
              <AlertTitle>Check these</AlertTitle>
              <AlertDescription className="text-amber-800">
                <ul className="list-disc pl-4">
                  {yellow.map((m, i) => (
                    <li key={`m${i}-${m}`}>{m}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}

          {/* ---- Party and dates ---- */}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-1.5 md:col-span-2">
              <Label>{partyLabel}</Label>
              <Combobox
                options={partyOptions}
                value={form.party.id ?? ""}
                onChange={(id) => {
                  const p = parties.find((x) => x.id === id);
                  set({ party: { ...form.party, kind: meta.partyKind, id, name: p?.name ?? null, matched: true } });
                }}
                placeholder={lookupsLoading ? "Loading…" : `Pick a ${partyLabel.toLowerCase()}`}
                searchPlaceholder={`Search ${purchase ? "suppliers" : "customers"}…`}
                invalidLabel={partyInvalid}
                className={cn(partyMsgs.errors.length && "border-destructive ring-3 ring-destructive/15", !partyMsgs.errors.length && partyMsgs.warnings.length && "border-amber-400")}
              />
              {(form.party.nameOnDocument || form.party.taxNumberOnDocument) && (
                <p className="text-xs text-muted-foreground">
                  On the document: {[form.party.nameOnDocument, form.party.taxNumberOnDocument && `tax no. ${form.party.taxNumberOnDocument}`].filter(Boolean).join(" · ")}
                </p>
              )}
              <FieldMsgs msgs={partyMsgs} />
            </div>

            <DateField label={purchase ? "Order date" : form.docType === "quotation" ? "Quotation date" : "Order date"} value={form.documentDate} onChange={(v) => set({ documentDate: v })} />
            {form.docType === "quotation" ? (
              <DateField label="Valid until" value={form.validUntil ?? null} onChange={(v) => set({ validUntil: v })} />
            ) : (
              <DateField label="Requested delivery" value={form.requestedDeliveryDate ?? null} onChange={(v) => set({ requestedDeliveryDate: v })} />
            )}
            {form.docType === "quotation" && form.requestedDeliveryDate && (
              <DateField
                label="Requested delivery"
                hint="Added to the comment"
                value={form.requestedDeliveryDate}
                onChange={(v) => set({ requestedDeliveryDate: v })}
              />
            )}
            {purchase ? (
              <div className="space-y-1.5">
                <Label htmlFor="ref">Supplier reference</Label>
                <Input id="ref" value={form.documentNumberOnDocument ?? ""} onChange={(e) => set({ documentNumberOnDocument: e.target.value })} placeholder="Their offer or order no." />
              </div>
            ) : (
              form.documentNumberOnDocument && (
                <div className="space-y-1.5">
                  <Label>Customer reference</Label>
                  <p className="num flex h-9 items-center text-sm text-foreground">{form.documentNumberOnDocument}</p>
                </div>
              )
            )}
            <div className="space-y-1.5">
              <Label>Currency</Label>
              <p className="flex h-9 items-center gap-2 text-sm text-foreground">
                {cur}
                {form.pricesIncludeTax && <Badge variant="outline">Prices include VAT</Badge>}
              </p>
            </div>
          </div>

          {/* ---- Lines ---- */}
          {/* a table when the form is wide, one card per line when it isn't (phones, tablets, laptops with the sidebar) */}
          <div className="@container rounded-lg border">
            <div className={cn("hidden gap-3 border-b bg-muted/40 px-4 py-2.5 text-sm font-medium text-muted-foreground @4xl:grid", LINE_COLS)}>
              <span>#</span>
              <span>Product</span>
              <span>Quantity</span>
              <span>Unit</span>
              <span className="text-right">Price</span>
              <span>VAT</span>
              <span className="text-right">Line total</span>
              <span />
            </div>
            <div>
                {form.lines.map((l, i) => {
                  const item = at({ kind: "line", lineNo: l.lineNo, column: "itemCode" });
                  const qty = at({ kind: "line", lineNo: l.lineNo, column: "quantity" });
                  const price = at({ kind: "line", lineNo: l.lineNo, column: "unitPrice" });
                  const tax = at({ kind: "line", lineNo: l.lineNo, column: "taxRate" });
                  const unit = at({ kind: "line", lineNo: l.lineNo, column: "unit" });
                  const offer = cheaper.find((o) => o.lineNo === l.lineNo && o.itemCode === l.itemCode);
                  const done = ordered.find((o) => o.lineNo === l.lineNo && o.itemCode === l.itemCode);
                  const units = l.allowedUnits?.length ? l.allowedUnits : l.unit ? [l.unit] : [];
                  const onDoc = l.descriptionOnDocument && l.descriptionOnDocument.toLowerCase() !== (l.itemName ?? "").toLowerCase() ? l.descriptionOnDocument : null;
                  return (
                    <div key={l.lineNo} className={cn("grid grid-cols-2 gap-3 border-b px-4 py-4 last:border-b-0 @4xl:items-start @4xl:py-3", LINE_COLS)}>
                      <div className="col-span-2 flex items-center justify-between @4xl:col-span-1 @4xl:block @4xl:pt-2">
                        <span className="num text-sm text-muted-foreground">
                          <span className="font-medium text-foreground @4xl:hidden">Line </span>
                          {i + 1}
                        </span>
                        <span className="@4xl:hidden">{removeLine(l.lineNo, i)}</span>
                      </div>
                      <div className="col-span-2 min-w-0 @4xl:col-span-1">
                        <CellLabel>Product</CellLabel>
                        <Combobox
                          options={itemOptions}
                          value={l.itemCode ?? ""}
                          onChange={(code) => {
                            const it = lookups?.items.find((x) => x.code === code);
                            if (it) setLine(l.lineNo, applyItem(l, it, form));
                          }}
                          placeholder={lookupsLoading ? "Loading…" : "Pick a product"}
                          searchPlaceholder="Search products…"
                          invalidLabel={l.itemCode ? (l.itemName ?? l.itemCode) : (l.descriptionOnDocument ?? undefined)}
                          className={cellTone(item)}
                        />
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {onDoc && <span className="text-xs text-muted-foreground">On the document: “{onDoc}”</span>}
                          {offer && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Badge className="cursor-default border-transparent bg-emerald-50 text-emerald-700">
                                  <TrendingDown /> Cheaper at {offer.cheaperSupplier.name}
                                </Badge>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-sm">{offer.message}</TooltipContent>
                            </Tooltip>
                          )}
                          {done && (
                            <Badge className="border-transparent bg-sky-50 text-sky-700">
                              <PackageCheck /> Ordered from {done.supplier.name}
                              {done.numeraNumber ? ` · PO ${done.numeraNumber}` : ""}
                            </Badge>
                          )}
                        </div>
                        <FieldMsgs msgs={item} />
                      </div>
                      <div>
                        <CellLabel>Quantity</CellLabel>
                        <Input
                          type="number"
                          min={0}
                          step="any"
                          inputMode="decimal"
                          value={l.quantity ?? ""}
                          onChange={(e) => setLine(l.lineNo, { quantity: e.target.value === "" ? null : Number(e.target.value) })}
                          className={cn("num text-right", cellTone(qty))}
                          aria-label={`Quantity, line ${i + 1}`}
                        />
                        <FieldMsgs msgs={qty} />
                      </div>
                      <div>
                        <CellLabel>Unit</CellLabel>
                        {units.length > 1 ? (
                          <Select value={l.unit ?? undefined} onValueChange={(v) => setLine(l.lineNo, { unit: v })}>
                            <SelectTrigger className={cn("w-full", cellTone(unit))} aria-label={`Unit, line ${i + 1}`}>
                              <SelectValue placeholder="Unit" />
                            </SelectTrigger>
                            <SelectContent>
                              {units.map((u) => (
                                <SelectItem key={u} value={u}>
                                  {u}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <p className="flex h-9 items-center text-sm text-foreground">{l.unit || "—"}</p>
                        )}
                        <FieldMsgs msgs={unit} />
                      </div>
                      <div className="@4xl:text-right">
                        <CellLabel>Price</CellLabel>
                        {/* Prices are always editable. On sales documents Numera normally prices lines from its own
                            price list, so a changed sales price is sent as an override (overridePrice). */}
                          <Input
                            type="number"
                            min={0}
                            step="any"
                            inputMode="decimal"
                            value={l.unitPrice ?? ""}
                            placeholder={purchase ? "Numera fills it" : "Enter price"}
                            onChange={(e) => {
                              const v = e.target.value === "" ? null : Number(e.target.value);
                              if (purchase) return setLine(l.lineNo, { unitPrice: v });
                              // sales: remember Numera's price the first time, so typing it back undoes the override
                              const list = l.listPrice !== undefined ? l.listPrice : l.priceSource === "numera_price_list" ? l.unitPrice : null;
                              const isList = list != null && v === list;
                              setLine(l.lineNo, { unitPrice: v, listPrice: list, overridePrice: !isList && v != null, priceSource: isList ? "numera_price_list" : "manual" });
                            }}
                            className={cn("num text-right", cellTone(price))}
                            aria-label={`Price, line ${i + 1}`}
                          />
                        {!purchase && l.listPrice != null && l.unitPrice !== l.listPrice && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <p className="num cursor-default text-xs text-amber-700">Numera price: {fmtMoney(l.listPrice, cur)}</p>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-xs">
                              You changed Numera&apos;s price. Numera accepts a different price only if FlowOps has the price-override permission;
                              otherwise Submit shows an error on this cell.
                            </TooltipContent>
                          </Tooltip>
                        )}
                        {!purchase && l.priceOnDocument != null && l.priceOnDocument !== l.unitPrice && (
                          <p className="num text-xs text-muted-foreground">document: {fmtMoney(l.priceOnDocument, cur)}</p>
                        )}
                        <FieldMsgs msgs={price} />
                      </div>
                      <div>
                        <CellLabel>VAT</CellLabel>
                        <Select value={l.taxRate != null ? String(l.taxRate) : undefined} onValueChange={(v) => {
                            const rate = Number(v);
                            if (purchase) return setLine(l.lineNo, { taxRate: rate });
                            // sales: remember the product's VAT the first time, so choosing it again undoes the override
                            const list = l.listTaxRate !== undefined ? l.listTaxRate : l.taxRate;
                            setLine(l.lineNo, { taxRate: rate, listTaxRate: list, overrideTax: list != null && rate !== list });
                          }}>
                            <SelectTrigger className={cn("w-full", cellTone(tax))} aria-label={`VAT, line ${i + 1}`}>
                              <SelectValue placeholder="VAT" />
                            </SelectTrigger>
                            <SelectContent>
                              {VAT_RATES.map((r) => (
                                <SelectItem key={r} value={String(r)}>
                                  {r}%
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        {!purchase && l.overrideTax && l.listTaxRate != null && <p className="num text-xs text-amber-700">Numera VAT: {l.listTaxRate}%</p>}
                        <FieldMsgs msgs={tax} />
                      </div>
                      <div className="col-span-2 flex items-baseline justify-between border-t pt-3 @4xl:col-span-1 @4xl:block @4xl:border-t-0 @4xl:pt-2 @4xl:text-right">
                        <span className="text-sm text-muted-foreground @4xl:hidden">Line total</span>
                        <span className="num font-medium text-foreground">{fmtMoney(l.amountExclTax ?? 0, cur)}</span>
                      </div>
                      <div className="hidden @4xl:block @4xl:pt-0.5">{removeLine(l.lineNo, i)}</div>
                    </div>
                  );
                })}
            </div>
            <div className="border-t px-3 py-2">
              <Button variant="ghost" size="sm" onClick={() => set({ lines: [...form.lines, emptyLine(nextLineNo(form))] })}>
                <Plus /> Add line
              </Button>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-[1fr_320px]">
            <div className="space-y-1.5">
              <Label htmlFor="comment">Comment</Label>
              <Textarea id="comment" className="min-h-24" value={form.comment ?? ""} onChange={(e) => set({ comment: e.target.value })} />
            </div>
            <dl className="num space-y-1.5 self-end rounded-lg bg-muted/40 p-4 text-sm">
              <Row label="Without VAT" value={fmtMoney(form.totals?.exclTax ?? 0, cur)} />
              <Row label="VAT" value={fmtMoney(form.totals?.tax ?? 0, cur)} />
              <Row label="Total" value={fmtMoney(form.totals?.inclTax ?? 0, cur)} strong />
              {form.totalOnDocument != null && <Row label="Total on the document" value={fmtMoney(form.totalOnDocument, cur)} />}
              <p className="pt-1 text-xs text-muted-foreground">Estimate: Numera calculates the final totals when it creates the draft.</p>
            </dl>
          </div>
        </CardContent>

        <CardFooter className="flex flex-wrap items-center gap-3 border-t py-4">
          {onDismiss && (
            <Button variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={onDismiss} disabled={busy}>
              Dismiss form
            </Button>
          )}
          <span className="w-full text-sm text-muted-foreground sm:ml-auto sm:w-auto">
            {blockers > 0 ? `Fix ${blockers} ${blockers === 1 ? "problem" : "problems"} to submit` : "Numera gets a draft you confirm there."}
          </span>
          <Button size="lg" className="w-full sm:w-auto" onClick={onSubmit} disabled={busy || blockers > 0}>
            {busy ? "Creating draft…" : "Create draft in Numera"}
          </Button>
        </CardFooter>
      </Card>

      {suggestions.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {suggestions.map((s) => (
            <Card key={s.supplier.id} className="gap-3 border-emerald-200">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <TrendingDown className="size-4 text-emerald-600" /> Cheaper supplier: {s.supplier.name}
                </CardTitle>
                <CardDescription>{s.summary}</CardDescription>
                <CardAction>
                  <Badge className="border-transparent bg-emerald-50 text-emerald-700">Save ~{fmtMoney(s.totalSavingMkd, "MKD")}</Badge>
                </CardAction>
              </CardHeader>
              <CardFooter>
                <Button variant="outline" className="h-auto min-h-9 w-full whitespace-normal sm:w-auto" onClick={() => onOpenSuggestion(s)} disabled={busy}>
                  Create quotation to {s.supplier.name}
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/** Columns of a line when the form is wide enough to show the lines as a table. */
const LINE_COLS = "@4xl:grid-cols-[1.5rem_minmax(0,1fr)_6.5rem_6rem_8rem_6rem_7.5rem_2.25rem]";

/** A cell's name above its field, only while the lines show as cards. */
function CellLabel({ children }: { children: string }) {
  return <span className="mb-1 block text-xs font-medium text-muted-foreground @4xl:hidden">{children}</span>;
}

const cellTone = (m: Msgs) => cn(m.errors.length ? "border-destructive ring-3 ring-destructive/15" : m.warnings.length ? "border-amber-400" : "");

function FieldMsgs({ msgs }: { msgs: Msgs }) {
  if (!msgs.errors.length && !msgs.warnings.length) return null;
  return (
    <div className="mt-1 space-y-0.5 text-xs">
      {msgs.errors.map((m, i) => (
        <p key={`e${i}-${m}`} className="text-destructive">
          {m}
        </p>
      ))}
      {msgs.warnings.map((m, i) => (
        <p key={`w${i}-${m}`} className="text-amber-700">
          {m}
        </p>
      ))}
    </div>
  );
}

function DateField({ label, hint, value, onChange }: { label: string; hint?: string; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <div className="space-y-1.5">
      <Label>
        {label}
        {hint && <span className="font-normal text-muted-foreground">· {hint}</span>}
      </Label>
      <Input type="date" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className="num" />
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-4", strong ? "border-t pt-1.5 text-base font-semibold text-foreground" : "text-muted-foreground")}>
      <dt>{label}</dt>
      <dd className={strong ? "" : "text-foreground"}>{value}</dd>
    </div>
  );
}
