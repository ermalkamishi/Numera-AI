import { connection } from "next/server";
import { AlertCircle, Boxes, Receipt, TrendingDown, TrendingUp, Users } from "lucide-react";
import { getDashboard } from "@/lib/dashboard";
import { fmtMoney, fmtNum } from "@/lib/format";
import { RevenueChart } from "./RevenueChart";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const statusStyle: Record<string, string> = {
  PAID: "bg-emerald-50 text-emerald-700",
  OVERDUE: "bg-red-50 text-red-700",
  CONFIRMED: "bg-sky-50 text-sky-700",
};
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

export async function Dashboard() {
  await connection(); // read the snapshot on every request
  const d = await getDashboard();

  if (!d) {
    return (
      <Card className="gap-0 px-6 py-10 text-center text-sm text-gray-500">
        No Numera data yet. Run <code className="rounded bg-gray-100 px-1.5 py-0.5">npm run sync:numera</code> to load the company&apos;s data.
      </Card>
    );
  }

  const k = d.kpis;
  const growth = k.revenuePrev12m > 0 ? ((k.revenue12m - k.revenuePrev12m) / k.revenuePrev12m) * 100 : null;
  const synced = d.syncedAt ? new Date(d.syncedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : null;

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">{d.company.name}</h2>
          <p className="text-sm text-gray-500">
            {[d.company.taxNumber && `Tax no. ${d.company.taxNumber}`, d.company.city, `Base currency ${d.company.currency}`].filter(Boolean).join(" · ")}
          </p>
        </div>
        {synced && <p className="text-xs text-gray-500">Numera data synced {synced}</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={TrendingUp} title="Net sales · last 12 months" value={fmtMoney(k.revenue12m, d.company.currency)}>
          {growth !== null && (
            <span className={growth >= 0 ? "text-emerald-600" : "text-red-600"}>
              {growth >= 0 ? <TrendingUp className="mr-1 inline size-3.5" /> : <TrendingDown className="mr-1 inline size-3.5" />}
              {growth >= 0 ? "+" : ""}
              {fmtNum(growth, 1)}% vs previous 12 months
            </span>
          )}
          {growth === null && <span>{fmtNum(k.invoices12m)} invoices</span>}
        </Kpi>
        <Kpi icon={Receipt} title="Open receivables" value={fmtMoney(k.openReceivables, d.company.currency)}>
          <span className="text-red-600">
            <AlertCircle className="mr-1 inline size-3.5" />
            {fmtMoney(k.overdueAmount, d.company.currency)} overdue · {k.overdueCount} invoices
          </span>
        </Kpi>
        <Kpi icon={Users} title="Customers" value={fmtNum(k.customersTotal)}>
          {k.activeCustomers} bought in the last 12 months
        </Kpi>
        <Kpi icon={Boxes} title="Sellable items" value={fmtNum(k.sellableItems)}>
          {fmtNum(k.invoices12m)} invoices in the last 12 months
        </Kpi>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <Card className="gap-0 p-5">
          <h3 className="mb-3 font-semibold text-gray-900">Trend: Net sales by month</h3>
          <div className="h-72">
            <RevenueChart data={d.monthly} />
          </div>
        </Card>

        <Card className="gap-0 py-0 overflow-hidden">
          <h3 className="border-b border-line px-5 py-4 font-semibold text-gray-900">Top customers · 12 months</h3>
          <table className="num w-full text-sm">
            <tbody>
              {d.topCustomers.map((c) => (
                <tr key={c.name} className="border-b border-line last:border-0">
                  <td className="px-5 py-2.5">
                    <span className="block font-medium text-gray-900">{c.name}</span>
                    <span className="text-xs text-gray-500">
                      {c.invoices} invoices{c.open > 0 ? ` · ${fmtMoney(c.open)} open` : ""}
                    </span>
                  </td>
                  <td className="px-5 py-2.5 text-right font-medium">{fmtMoney(c.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <Card className="gap-0 py-0 overflow-hidden">
        <h3 className="border-b border-line px-5 py-4 font-semibold text-gray-900">Recent outbound invoices</h3>
        <div className="overflow-x-auto">
          <table className="num w-full min-w-[760px] text-sm whitespace-nowrap">
            <thead>
              <tr className="border-b border-line text-left text-gray-500">
                <th className="px-5 py-2.5 font-medium">Number</th>
                <th className="px-3 py-2.5 font-medium">Customer</th>
                <th className="px-3 py-2.5 font-medium">Date</th>
                <th className="px-3 py-2.5 font-medium">Due</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 text-right font-medium">Total</th>
                <th className="px-5 py-2.5 text-right font-medium">Open</th>
              </tr>
            </thead>
            <tbody>
              {d.recentInvoices.map((i) => (
                <tr key={i.id} className="border-b border-line last:border-0">
                  <td className="px-5 py-2.5 font-medium text-gray-900">{i.number}</td>
                  <td className="min-w-40 px-3 py-2.5 whitespace-normal">{i.customer}</td>
                  <td className="px-3 py-2.5 text-gray-600">{i.date}</td>
                  <td className="px-3 py-2.5 text-gray-600">{i.dueDate}</td>
                  <td className="px-3 py-2.5">
                    <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${statusStyle[i.status] ?? "bg-gray-100 text-gray-600"}`}>{label(i.status)}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right">{fmtMoney(i.total, i.currency)}</td>
                  <td className="px-5 py-2.5 text-right text-gray-600">{i.open > 0 ? fmtMoney(i.open, i.currency) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </section>
  );
}

function Kpi({ icon: Icon, title, value, children }: { icon: typeof Users; title: string; value: string; children?: React.ReactNode }) {
  return (
    <Card className="gap-0 p-5">
      <div className="mb-3 flex items-center gap-2 text-sm text-gray-500">
        <span className="grid size-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
          <Icon className="size-4" />
        </span>
        {title}
      </div>
      <p className="num text-2xl font-semibold text-gray-900">{value}</p>
      <p className="mt-1 text-xs text-gray-500">{children}</p>
    </Card>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-10 w-72" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[120px] rounded-xl bg-card" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl bg-card" />
    </div>
  );
}
