"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check, Loader2, Plus, Trash2, X } from "lucide-react";
import type { ApiMeta, DraftInvoice, InvoiceLine } from "@/lib/types";
import { ModeBadge } from "@/components/PageHeader";
import { fmtMoney } from "@/lib/format";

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
  const lockedTitle = locked ? "Set by Numera's price list" : undefined;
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

  const setLine = (i: number, patch: Partial<InvoiceLine>) =>
    setDraft((d) => ({ ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));

  const net = draft.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const vatByRate = VAT_RATES.map((r) => ({
    rate: r,
    amount: draft.lines.filter((l) => l.vatRate === r).reduce((s, l) => s + (l.quantity * l.unitPrice * r) / 100, 0),
  })).filter((v) => v.amount > 0);
  const vat = vatByRate.reduce((s, v) => s + v.amount, 0);

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-gray-900">{L.title}</h2>
            <span className="rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-600">from {draft.source.toUpperCase()}</span>
          </div>
          <ModeBadge mode={meta.mode} note={meta.note} />
        </div>

        <div className="grid gap-4 p-5 md:grid-cols-2 lg:grid-cols-4">
          <Field label="Customer" className="md:col-span-2">
            {master ? (
              <select
                className="input"
                value={draft.customer.id ?? master.customers.find((c) => c.code && c.code === draft.customer.code)?.id ?? ""}
                onChange={(e) => {
                  const c = master.customers.find((x) => x.id === e.target.value);
                  if (c) setDraft({ ...draft, customer: { id: c.id, code: c.code, name: c.name, city: c.city, taxId: c.taxId } });
                }}
              >
                {!master.customers.some((c) => c.id === draft.customer.id || (c.code && c.code === draft.customer.code)) && (
                  <option value="">{draft.customer.name} (not found in Numera)</option>
                )}
                {master.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.city ? ` · ${c.city}` : ""}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className="input"
                value={draft.customer.name}
                onChange={(e) => setDraft({ ...draft, customer: { ...draft.customer, name: e.target.value } })}
              />
            )}
            <span className="mt-1 block text-xs text-gray-500">{draft.customer.code}{draft.customer.city ? ` · ${draft.customer.city}` : ""}</span>
          </Field>
          <Field label={L.date}>
            <input type="date" className="input" value={draft.invoiceDate} onChange={(e) => setDraft({ ...draft, invoiceDate: e.target.value })} />
          </Field>
          <Field label={L.due}>
            <input type="date" className="input" value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
          </Field>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-y border-line bg-gray-50/60 text-left text-gray-500">
                <th className="px-5 py-2.5 font-medium">Item</th>
                <th className="px-2 py-2.5 text-right font-medium">Qty</th>
                <th className="px-2 py-2.5 font-medium">Unit</th>
                <th className="px-2 py-2.5 text-right font-medium">Unit price</th>
                <th className="px-2 py-2.5 font-medium">VAT</th>
                <th className="px-2 py-2.5 text-right font-medium">Amount</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {draft.lines.map((l, i) => (
                <tr key={i} className="border-b border-line">
                  <td className="px-5 py-2">
                    {master ? (
                      <select className="input py-1.5" value={master.items.some((it) => it.code === l.itemCode) ? l.itemCode : ""} onChange={(e) => pickItem(i, e.target.value)}>
                        {!master.items.some((it) => it.code === l.itemCode) && <option value="">{l.description || "Choose an item"} (not in Numera)</option>}
                        {master.items.map((it) => (
                          <option key={it.code} value={it.code}>
                            {it.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input className="input py-1.5" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
                    )}
                    <span className="mt-0.5 block text-xs text-gray-500">{l.itemCode}</span>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min={0}
                      className="input num w-20 py-1.5 text-right"
                      value={l.quantity}
                      onChange={(e) => setLine(i, { quantity: Number(e.target.value) })}
                    />
                  </td>
                  <td className="px-2 py-2 text-gray-600">{l.unit}</td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      disabled={locked}
                      title={lockedTitle}
                      className="input num w-28 py-1.5 text-right disabled:bg-gray-50 disabled:text-gray-500"
                      value={l.unitPrice}
                      onChange={(e) => setLine(i, { unitPrice: Number(e.target.value) })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <select disabled={locked} title={lockedTitle} className="input w-20 py-1.5 disabled:bg-gray-50 disabled:text-gray-500" value={l.vatRate} onChange={(e) => setLine(i, { vatRate: Number(e.target.value) })}>
                      {VAT_RATES.map((r) => (
                        <option key={r} value={r}>{r}%</option>
                      ))}
                    </select>
                  </td>
                  <td className="num px-2 py-2 text-right font-medium">{fmtMoney(l.quantity * l.unitPrice, draft.currency)}</td>
                  <td className="pr-3">
                    <button
                      className="rounded p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                      aria-label="Remove line"
                      onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, j) => j !== i) })}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3">
          <button
            className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700"
            onClick={() =>
              setDraft({
                ...draft,
                lines: [
                  ...draft.lines,
                  master?.items[0]
                    ? {
                        itemCode: master.items[0].code,
                        description: master.items[0].name,
                        quantity: 1,
                        unit: master.items[0].unit,
                        unitPrice: master.items[0].price,
                        vatRate: master.items[0].vatRate,
                      }
                    : { itemCode: "", description: "New item", quantity: 1, unit: "pc", unitPrice: 0, vatRate: 18 },
                ],
              })
            }
          >
            <Plus className="size-4" /> Add line
          </button>
        </div>
      </div>

      <div className="space-y-5">
        <div className="card p-5">
          <h3 className="mb-3 font-semibold text-gray-900">Totals</h3>
          {locked && (
            <p className="mb-3 rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-600">
              Prices and VAT come from Numera&apos;s price list. Numera recalculates the final amounts when the draft is created.
            </p>
          )}
          <dl className="num space-y-2 text-sm">
            <Row label="Net amount" value={fmtMoney(net, draft.currency)} />
            {vatByRate.map((v) => (
              <Row key={v.rate} label={`VAT ${v.rate}%`} value={fmtMoney(v.amount, draft.currency)} />
            ))}
            <div className="border-t border-line pt-2">
              <Row label="Total including tax" value={fmtMoney(net + vat, draft.currency)} strong />
            </div>
          </dl>
        </div>

        <div className="card p-5">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-semibold text-gray-900">AI confidence</span>
            <span className="num font-medium">{Math.round(draft.confidence * 100)}%</span>
          </div>
          <div className="h-2 rounded-full bg-gray-100">
            <div
              className={`h-2 rounded-full ${draft.confidence >= 0.85 ? "bg-emerald-500" : draft.confidence >= 0.6 ? "bg-amber-500" : "bg-red-500"}`}
              style={{ width: `${draft.confidence * 100}%` }}
            />
          </div>
          {draft.warnings?.map((w) => (
            <p key={w} className="mt-3 flex gap-2 text-sm text-amber-700">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {w}
            </p>
          ))}
        </div>

        <div className="flex gap-3">
          <button className="btn btn-primary flex-1" disabled={busy || draft.lines.length === 0} onClick={() => onApprove(draft)}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            {L.approve}
          </button>
          <button className="btn btn-ghost" disabled={busy} onClick={onReject}>
            <X className="size-4" /> Discard
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-sm text-gray-500">{label}</span>
      {children}
    </label>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "font-semibold text-gray-900" : "text-gray-600"}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
