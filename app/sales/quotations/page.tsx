import { Suspense } from "react";
import { connection } from "next/server";
import { Loader2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { QuotationsWorkspace } from "@/components/quotations/QuotationsWorkspace";
import { getInvoicingData } from "@/lib/invoices";

export default function Page() {
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Sales", href: "/" }, { label: "Quotations" }]}
        title="Quotations"
        subtitle="Offers to customers: the first step towards an order and an invoice."
      />
      <Suspense
        fallback={
          <div className="card flex h-64 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-brand-600" />
          </div>
        }
      >
        <Quotations />
      </Suspense>
    </>
  );
}

async function Quotations() {
  await connection(); // read the Numera snapshot at request time
  const { company, invoices, defaultId } = await getInvoicingData("quotation");
  return <QuotationsWorkspace company={company} quotations={invoices} defaultId={defaultId} />;
}
