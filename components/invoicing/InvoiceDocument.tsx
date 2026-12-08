import type { CompanyHeader, DocKind, InvoiceDetail } from "@/lib/invoices";
import { fmtMoney, fmtNum } from "@/lib/format";
import { StatusBadge } from "./StatusBadge";
import { Card } from "@/components/ui/card";

const TERMS: Record<string, string> = {
  DUE_ON_RECEIPT: "Due on receipt",
  NET_15: "Net 15 days",
  NET_30: "Net 30 days",
  NET_45: "Net 45 days",
  NET_60: "Net 60 days",
  END_OF_MONTH: "End of month",
  CASH_INVOICE: "Cash invoice",
};

const LABELS: Record<DocKind, { title: string; party: string; date: string; second: string }> = {
  invoice: { title: "Invoice", party: "Bill to", date: "Invoice date", second: "Due date" },
  quotation: { title: "Quotation", party: "Bill to", date: "Quotation date", second: "Valid until" },
  salesOrder: { title: "Sales order", party: "Customer", date: "Order date", second: "Delivery date" },
  purchaseOrder: { title: "Purchase order", party: "Supplier", date: "Order date", second: "Delivery date" },
};

/** A sales document (invoice, quotation, order) laid out like the printed document. */
export function InvoiceDocument({
  invoice: inv,
  company,
  kind = "invoice",
}: {
  invoice: InvoiceDetail;
  company: CompanyHeader;
  kind?: DocKind;
}) {
  const q = kind === "quotation";
  const order = kind === "salesOrder" || kind === "purchaseOrder";
  const L = LABELS[kind];
  const cur = inv.currency;
  return (
    <Card className="gap-0 py-0 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-6 border-b border-line px-4 py-5 sm:px-8 sm:py-7">
        <div>
          <p className="text-lg font-semibold text-gray-900">{company.name}</p>
          <p className="mt-1 text-sm text-gray-500">{company.address}</p>
          {company.taxNumber && <p className="text-sm text-gray-500">Tax no. {company.taxNumber}</p>}
          {(company.email || company.phone) && <p className="text-sm text-gray-500">{[company.email, company.phone].filter(Boolean).join(" · ")}</p>}
        </div>
        <div className="sm:text-right">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{L.title}</p>
          <p className="num text-2xl font-semibold text-gray-900">{inv.number}</p>
          <div className="mt-2 flex gap-1.5 sm:justify-end">
            <StatusBadge status={inv.status} />
            {!order && inv.paymentStatus && inv.paymentStatus !== inv.status && <StatusBadge status={inv.paymentStatus} />}
          </div>
        </div>
      </div>

      <div className="grid gap-6 border-b border-line px-4 sm:px-8 py-6 text-sm sm:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-500">{L.party}</p>
          <p className="font-medium text-gray-900">{inv.customer}</p>
          {inv.customerAddress && <p className="text-gray-600">{inv.customerAddress}</p>}
          {inv.customerTaxNumber && <p className="text-gray-600">Tax no. {inv.customerTaxNumber}</p>}
        </div>
        <dl className="num grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 sm:justify-self-end">
          <dt className="text-gray-500">{L.date}</dt>
          <dd className="text-right text-gray-900">{inv.date}</dd>
          <dt className="text-gray-500">{L.second}</dt>
          <dd className="text-right text-gray-900">{(q ? inv.validUntil : inv.dueDate) || "—"}</dd>
          {inv.paymentTerm && (
            <>
              <dt className="text-gray-500">Payment term</dt>
              <dd className="text-right text-gray-900">{TERMS[inv.paymentTerm] ?? inv.paymentTerm}</dd>
            </>
          )}
          <dt className="text-gray-500">Currency</dt>
          <dd className="text-right text-gray-900">{cur}</dd>
        </dl>
      </div>

      <div className="overflow-x-auto">
        <table className="num w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-line bg-gray-50/60 text-left text-gray-500">
              <th className="px-4 sm:px-8 py-2.5 font-medium">Item</th>
              <th className="px-3 py-2.5 text-right font-medium">Qty</th>
              <th className="px-3 py-2.5 text-right font-medium">Unit price</th>
              <th className="px-3 py-2.5 text-right font-medium">Disc.</th>
              <th className="px-3 py-2.5 text-right font-medium">VAT</th>
              <th className="px-4 sm:px-8 py-2.5 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l, i) => (
              <tr key={i} className="border-b border-line last:border-0">
                <td className="px-4 sm:px-8 py-3">
                  <span className="font-medium text-gray-900">{l.name}</span>
                  <span className="ml-2 text-xs text-gray-500">{l.code}</span>
                  {l.description && <span className="block text-xs text-gray-500">{l.description}</span>}
                </td>
                <td className="px-3 py-3 text-right">
                  {fmtNum(l.quantity, l.quantity % 1 ? 2 : 0)} <span className="text-gray-500">{l.unit}</span>
                </td>
                <td className="px-3 py-3 text-right">{fmtMoney(l.unitPrice, cur)}</td>
                <td className="px-3 py-3 text-right text-gray-600">{l.discount ? `${fmtNum(l.discount, 0)}%` : "—"}</td>
                <td className="px-3 py-3 text-right text-gray-600">{l.taxRate}%</td>
                <td className="px-4 sm:px-8 py-3 text-right font-medium">{fmtMoney(l.amountExclTax, cur)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end border-t border-line px-4 sm:px-8 py-6">
        <dl className="num w-full max-w-xs space-y-1.5 text-sm">
          <div className="flex justify-between text-gray-600">
            <dt>Net amount</dt>
            <dd>{fmtMoney(inv.netTotal, cur)}</dd>
          </div>
          {inv.taxes.map((t) => (
            <div key={t.rate} className="flex justify-between text-gray-600">
              <dt>VAT {t.rate}%</dt>
              <dd>{fmtMoney(t.amount, cur)}</dd>
            </div>
          ))}
          <div className="flex justify-between border-t border-line pt-2 text-base font-semibold text-gray-900">
            <dt>Total</dt>
            <dd>{fmtMoney(inv.total, cur)}</dd>
          </div>
          {inv.open > 0 && inv.open < inv.total && (
            <div className="flex justify-between text-red-600">
              <dt>Still open</dt>
              <dd>{fmtMoney(inv.open, cur)}</dd>
            </div>
          )}
        </dl>
      </div>

      {(inv.comment || inv.createdBy) && (
        <p className="border-t border-line px-4 sm:px-8 py-4 text-xs text-gray-500">
          {[inv.comment, inv.createdBy && `Issued by ${inv.createdBy}`].filter(Boolean).join(" · ")}
        </p>
      )}
    </Card>
  );
}
