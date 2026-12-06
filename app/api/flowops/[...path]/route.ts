import { FLOWOPS_ROUTES, forwardToFlowOps, isFlowOpsConfigured, type FlowOpsRoute } from "@/lib/flowops/server";
import { handleDemo } from "@/lib/flowops/mock";

// Proxy for the FlowOps n8n webhooks: /api/flowops/<route> → $FLOWOPS_BASE_URL/flowops/<route>.
// Status codes and JSON pass through unchanged. Without FLOWOPS_BASE_URL a local demo answers instead.
async function handle(method: "GET" | "POST", req: Request, ctx: RouteContext<"/api/flowops/[...path]">) {
  const route = (await ctx.params).path.join("/") as FlowOpsRoute;
  if (!(route in FLOWOPS_ROUTES) || FLOWOPS_ROUTES[route].method !== method) {
    return Response.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  if (!isFlowOpsConfigured()) return handleDemo(route, req);

  const search = new URL(req.url).search;
  if (method === "GET") return forwardToFlowOps(route, search);

  const type = req.headers.get("content-type") ?? "";
  if (type.includes("multipart/form-data")) {
    // re-sent as a fresh FormData so fetch writes its own boundary
    return forwardToFlowOps(route, search, await req.formData());
  }
  return forwardToFlowOps(route, search, await req.text(), "application/json");
}

export const GET = (req: Request, ctx: RouteContext<"/api/flowops/[...path]">) => handle("GET", req, ctx);
export const POST = (req: Request, ctx: RouteContext<"/api/flowops/[...path]">) => handle("POST", req, ctx);
