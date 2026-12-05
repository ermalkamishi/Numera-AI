import { Suspense } from "react";
import { connection } from "next/server";
import { Loader2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { InvoicingWorkspace } from "@/components/invoicing/InvoicingWorkspace";
import { getInvoicingData } from "@/lib/invoices";

export default function Page() {
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Sales", href: "/" }, { label: "Invoicing" }]}
        title="Invoicing"
        subtitle="Outbound invoices to your customers. Drop an invoice or dictate one, and the AI prepares the draft."
      />
      <Suspense
        fallback={
          <div className="card flex h-64 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-brand-600" />
          </div>
        }
      >
        <Invoicing />
      </Suspense>
    </>
  );
}

async function Invoicing() {
  await connection(); // read the Numera snapshot at request time
  const { company, invoices, defaultId } = await getInvoicingData();
  return <InvoicingWorkspace company={company} invoices={invoices} defaultId={defaultId} />;
}
