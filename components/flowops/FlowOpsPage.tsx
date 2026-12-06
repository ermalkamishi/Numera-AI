import { Suspense } from "react";
import { connection } from "next/server";
import { Skeleton } from "@/components/ui/skeleton";
import { getInvoicingData, type DocKind } from "@/lib/invoices";
import { isFlowOpsConfigured } from "@/lib/flowops/server";
import type { DocType } from "@/lib/flowops/types";
import { FlowOpsWorkspace } from "./FlowOpsWorkspace";

/** A Numera document page with the "Create with FlowOps" automation (docType is fixed per page). */
export function FlowOpsPage({ docType, docKind }: { docType: DocType; docKind: DocKind }) {
  return (
    <Suspense
      fallback={
        <div className="space-y-5">
          <Skeleton className="h-[150px] rounded-xl bg-card" />
          <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
            <Skeleton className="h-[520px] rounded-xl bg-card" />
            <Skeleton className="h-[520px] rounded-xl bg-card" />
          </div>
        </div>
      }
    >
      <Workspace docType={docType} docKind={docKind} />
    </Suspense>
  );
}

async function Workspace({ docType, docKind }: { docType: DocType; docKind: DocKind }) {
  await connection(); // snapshot and env are read at request time
  const { company, invoices, defaultId } = await getInvoicingData(docKind);
  return <FlowOpsWorkspace docType={docType} docKind={docKind} live={isFlowOpsConfigured()} company={company} docs={invoices} defaultId={defaultId} />;
}
