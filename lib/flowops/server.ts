// Server-side access to the FlowOps n8n webhooks. The base URL (and an optional key, once the
// webhooks get auth) live only in .env.local; the browser talks to /api/flowops/* instead.
import "server-only";

const BASE = process.env.FLOWOPS_BASE_URL?.replace(/\/+$/, "");
const KEY = process.env.FLOWOPS_API_KEY;
const KEY_HEADER = process.env.FLOWOPS_API_KEY_HEADER || "X-API-Key";

export const isFlowOpsConfigured = () => Boolean(BASE);

/** The webhooks the website may call, with their method and timeout (intake/fill read with AI: 10–40 s). */
export const FLOWOPS_ROUTES = {
  intake: { method: "POST", timeoutMs: 130_000 },
  "emails/fill": { method: "POST", timeoutMs: 130_000 },
  submit: { method: "POST", timeoutMs: 45_000 },
  "forms/dismiss": { method: "POST", timeoutMs: 30_000 },
  "forms/ordered": { method: "POST", timeoutMs: 30_000 },
  forms: { method: "GET", timeoutMs: 30_000 },
  emails: { method: "GET", timeoutMs: 30_000 },
  lookups: { method: "GET", timeoutMs: 30_000 },
} as const;
export type FlowOpsRoute = keyof typeof FLOWOPS_ROUTES;

/** Forward one call to n8n and pass its status and JSON back unchanged. */
export async function forwardToFlowOps(route: FlowOpsRoute, search: string, body?: BodyInit, contentType?: string): Promise<Response> {
  const { method, timeoutMs } = FLOWOPS_ROUTES[route];
  const headers: Record<string, string> = { Accept: "application/json" };
  if (contentType) headers["Content-Type"] = contentType;
  if (KEY) headers[KEY_HEADER] = KEY;

  let res: Response;
  try {
    res = await fetch(`${BASE}/flowops/${route}${search}`, { method, headers, body, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const timeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return Response.json(
      { ok: false, error: timeout ? `FlowOps did not answer within ${Math.round(timeoutMs / 1000)} s.` : "Could not reach FlowOps." },
      { status: timeout ? 504 : 502 },
    );
  }
  const text = await res.text();
  try {
    return Response.json(JSON.parse(text), { status: res.status });
  } catch {
    // n8n answers HTML/plain text when a webhook isn't published or the workflow crashed
    const snippet = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
    return Response.json({ ok: false, error: `FlowOps responded ${res.status}${snippet ? `: ${snippet}` : ""}` }, { status: res.ok ? 502 : res.status });
  }
}
