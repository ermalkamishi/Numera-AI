import { PageHeader } from "@/components/PageHeader";
import { FlowOpsPage } from "@/components/flowops/FlowOpsPage";

export default function Page() {
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Purchasing", href: "/" }, { label: "Outbound Orders" }]}
        title="Outbound Orders"
        subtitle="Purchase orders you send to suppliers."
      />
      <FlowOpsPage docType="purchase_order" docKind="purchaseOrder" />
    </>
  );
}
