import { PageHeader } from "@/components/PageHeader";
import { FlowOpsPage } from "@/components/flowops/FlowOpsPage";

export default function Page() {
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Sales", href: "/" }, { label: "Quotations" }]}
        title="Quotations"
        subtitle="Offers to customers: the first step towards an order and an invoice."
      />
      <FlowOpsPage docType="quotation" docKind="quotation" />
    </>
  );
}
