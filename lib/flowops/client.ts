// Browser-side calls to /api/flowops/* (the server proxies them to n8n).
// 200/400 answers are returned to the caller; 5xx, network errors and timeouts throw
// FlowOpsDown so the UI can offer "Something went wrong, please try again" with Retry.

export class FlowOpsDown extends Error {}

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

export async function callFlowOps<T>(
  route: string,
  opts: { method?: "GET" | "POST"; json?: unknown; body?: FormData; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<{ status: number; data: T }> {
  const { method = opts.json || opts.body ? "POST" : "GET", timeoutMs = 30_000 } = opts;
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;

  let res: Response;
  try {
    res = await fetch(`/api/flowops/${route}`, {
      method,
      signal,
      headers: opts.json ? { "Content-Type": "application/json" } : undefined,
      body: opts.json ? JSON.stringify(opts.json) : opts.body,
    });
  } catch (e) {
    if (opts.signal?.aborted) throw e; // cancelled by the user
    if (timeout.aborted) throw new FlowOpsDown(`No answer after ${Math.round(timeoutMs / 1000)} seconds.`);
    throw new FlowOpsDown("The network request failed.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: unknown; message?: string };
  if (res.status >= 500) {
    const detail = typeof data.error === "string" ? data.error : data.message;
    throw new FlowOpsDown(detail || `FlowOps responded ${res.status}.`);
  }
  return { status: res.status, data };
}

/** The message of a 400/ok:false answer, whichever field carries it. */
export function messageOf(data: { error?: unknown; message?: string } | null | undefined, fallback: string) {
  if (!data) return fallback;
  if (typeof data.error === "string") return data.error;
  return data.message || fallback;
}
