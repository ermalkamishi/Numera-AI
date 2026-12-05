import Link from "next/link";
import { ArrowRight, FileText, Mic, Truck, Upload, Clock, CheckCircle2, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";

const automations = [
  {
    href: "/invoices/ai",
    icon: FileText,
    title: "AI Invoice Draft",
    text: "Upload a PDF or dictate an invoice. The AI fills in the customer, items, quantities, prices and VAT, and creates a draft in Numera for you to approve.",
    tags: [
      { icon: Upload, label: "PDF upload" },
      { icon: Mic, label: "Voice dictation" },
      { icon: CheckCircle2, label: "Human approval" },
    ],
  },
  {
    href: "/stock/recommendations",
    icon: Truck,
    title: "Stock & Supplier Recommendations",
    text: "Using last month's data, see your top sellers, what to restock and how much, and which supplier is best on price, delivery and reliability.",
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
      <PageHeader
        crumbs={[{ label: "Home" }]}
        title="AI Automations"
        subtitle="Hand the repetitive work in Numera to AI and keep the final decision yourself."
      />

      <div className="grid gap-5 lg:grid-cols-2">
        {automations.map(({ href, icon: Icon, title, text, tags }) => (
          <Link key={href} href={href} className="card group flex flex-col p-6 transition-shadow hover:shadow-md">
            <div className="mb-4 grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-600">
              <Icon className="size-5" />
            </div>
            <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-gray-600">{text}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {tags.map((t) => (
                <span key={t.label} className="inline-flex items-center gap-1.5 rounded-md bg-gray-100 px-2.5 py-1 text-xs text-gray-700">
                  <t.icon className="size-3.5" /> {t.label}
                </span>
              ))}
            </div>
            <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600">
              Open <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        ))}
      </div>

      <div className="card mt-5 p-6">
        <h3 className="font-semibold text-gray-900">How it works</h3>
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
      </div>
    </>
  );
}
