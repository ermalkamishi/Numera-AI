import "server-only";

export const N8N = {
  invoice: process.env.N8N_INVOICE_WEBHOOK_URL,
  stock: process.env.N8N_STOCK_WEBHOOK_URL,
  quotation: process.env.N8N_QUOTATION_WEBHOOK_URL,
  secret: process.env.N8N_WEBHOOK_SECRET, // optional shared secret header
};

export async function callWebhook<T>(url: string, body: BodyInit, contentType?: string): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (contentType) headers["Content-Type"] = contentType;
  if (N8N.secret) headers["X-Webhook-Secret"] = N8N.secret;

  const res = await fetch(url, { method: "POST", body, headers, cache: "no-store" });
  if (!res.ok) throw new Error(`n8n webhook responded ${res.status}`);
  return (await res.json()) as T;
}
