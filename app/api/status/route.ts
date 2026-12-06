import { connection } from "next/server";
import { NUMERA_ENDPOINTS, isNumeraConfigured, numeraFetch } from "@/lib/numera";
import { N8N } from "@/lib/n8n";
import { isFlowOpsConfigured } from "@/lib/flowops/server";

// Health check: which integrations are configured, and whether Numera answers.
// Never returns secrets.
export async function GET() {
  await connection();
  let numera: "not_configured" | "ok" | "error" = "not_configured";
  let numeraError: string | undefined;
  let company: string | undefined;
  let scopes: string[] | undefined;
  if (isNumeraConfigured()) {
    try {
      const me = await numeraFetch<{ data: { company: { name: string }; scopes: string[] } }>(NUMERA_ENDPOINTS.me);
      company = me.data.company.name;
      scopes = me.data.scopes;
      numera = "ok";
    } catch (err) {
      numera = "error";
      numeraError = err instanceof Error ? err.message : "unknown";
    }
  }
  return Response.json({
    numera,
    numeraError,
    company,
    scopes,
    flowops: isFlowOpsConfigured(),
    n8nInvoice: Boolean(N8N.invoice),
    n8nStock: Boolean(N8N.stock),
  });
}
