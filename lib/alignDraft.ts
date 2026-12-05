// Makes an AI draft match what Numera will actually create: known items, Numera's units,
// and — when the API key can't override prices — Numera's own prices and VAT rates.
import "server-only";
import { canOverridePrices, listItems } from "./numera";
import { fmtMoney } from "./format";
import type { DraftInvoice } from "./types";

export async function alignDraftWithNumera(draft: DraftInvoice): Promise<{ draft: DraftInvoice; pricesLocked: boolean }> {
  const [items, override] = await Promise.all([listItems(), canOverridePrices()]);
  const byCode = new Map(items.filter((i) => i.code).map((i) => [i.code!.toLowerCase(), i]));
  const warnings = [...(draft.warnings ?? [])];
  const repriced: string[] = [];

  const lines = draft.lines.map((line) => {
    const item = byCode.get(line.itemCode.toLowerCase());
    if (!item) {
      warnings.push(`Item “${line.description}” (${line.itemCode || "no code"}) was not found in Numera — pick a valid item or remove the line.`);
      return line;
    }
    const next = { ...line, itemCode: item.code!, unit: line.unit || item.defaultSalesUnit };
    if (!override) {
      const price = item.prices.wholesale || item.prices.retail || 0;
      if (price && Math.abs(price - line.unitPrice) > 0.005) repriced.push(`${item.name}: ${fmtMoney(line.unitPrice)} → ${fmtMoney(price)}`);
      next.unitPrice = price || line.unitPrice;
      next.vatRate = item.taxRate ?? line.vatRate;
    }
    return next;
  });

  if (repriced.length) warnings.push(`Prices set to Numera's price list: ${repriced.join("; ")}.`);
  return { draft: { ...draft, lines, warnings }, pricesLocked: !override };
}
