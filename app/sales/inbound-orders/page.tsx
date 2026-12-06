import { PageHeader } from "@/components/PageHeader";
import { FlowOpsPage } from "@/components/flowops/FlowOpsPage";

export default function Page() {
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Sales", href: "/" }, { label: "Inbound Orders" }]}
        title="Inbound Orders"
        subtitle="Orders your customers send you, ready to deliver and invoice."
      />
      <FlowOpsPage docType="sales_order" docKind="salesOrder" />
    </>
  );
}
