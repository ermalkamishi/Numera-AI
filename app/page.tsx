import Link from "next/link";
import { ArrowRight, FileText, Mic, Truck, Upload, Clock, CheckCircle2, TrendingUp, Zap } from "lucide-react";
import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Dashboard, DashboardSkeleton } from "@/components/dashboard/Dashboard";
import { Card } from "@/components/ui/card";

const automations = [
  {
    href: "/sales/invoicing",
    icon: FileText,
    title: "Invoice automation",
    trigger: "Starts when you drop a PDF or dictate an invoice in Sales → Invoicing",
    text: "The AI fills in the customer, items, quantities, prices and VAT, and creates a draft in Numera for you to approve.",
    tags: [
      { icon: Upload, label: "PDF upload" },
      { icon: Mic, label: "Voice dictation" },
      { icon: CheckCircle2, label: "Human approval" },
    ],
  },
  {
    href: "/sales/invoicing",
    icon: Truck,
    title: "Stock & supplier check",
    trigger: "Runs by itself right after an invoice is created",
    text: "Checks how long the invoiced items will last, what to reorder and which supplier is best on price, delivery and reliability.",
    tags: [
      { icon: TrendingUp, label: "Top sellers" },
      { icon: Clock, label: "Days of cover" },
      { icon: Truck, label: "Supplier scoring" },
    ],
  },
];

export default function Home() {
  return (
    <>
     
      

      <div className="mt-8">
        <Suspense fallback={<DashboardSkeleton />}>
          <Dashboard />
        </Suspense>
      </div>

      <Card className="gap-0 mt-5 p-6">
        <h3 className="font-semibold text-gray-900">How the AI automations work</h3>
        <ol className="mt-4 grid gap-4 text-sm text-gray-600 md:grid-cols-4">
          {[
            ["1", "You upload, speak or open the report", "The website sends it to the server."],
            ["2", "n8n AI workflow runs", "It reads the document or last month's data from Numera."],
            ["3", "You review", "Every value is editable; nothing is saved yet."],
            ["4", "Approve", "A draft is created in Numera. Nothing gets posted without your approval."],
          ].map(([n, t, d]) => (
            <li key={n} className="flex gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-semibold text-white">{n}</span>
              <span>
                <span className="block font-medium text-gray-900">{t}</span>
                {d}
              </span>
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}
