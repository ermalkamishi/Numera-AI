import { PageHeader } from "@/components/PageHeader";
import { InvoiceAutomation } from "@/components/invoice/InvoiceAutomation";

export default function Page() {
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Sales", href: "/" }, { label: "Outbound Invoices", href: "/" }, { label: "AI Invoice Draft" }]}
        title="AI Invoice Draft"
        subtitle="Upload a PDF or dictate an invoice. The AI prepares a draft that you review and approve before it is created in Numera."
      />
      <InvoiceAutomation />
    </>
  );
}
