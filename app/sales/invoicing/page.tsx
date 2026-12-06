import { Suspense } from "react";
import { connection } from "next/server";
import { Skeleton } from "@/components/ui/skeleton";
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
          <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
            <Skeleton className="h-[520px] rounded-xl bg-card" />
            <Skeleton className="h-[520px] rounded-xl bg-card" />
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
