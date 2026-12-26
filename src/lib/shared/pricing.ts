/** Price calculation. The server is authoritative; the client uses the same code only for display. */
import type { OrderLine, Product } from "./types";

export class PricingError extends Error {}

export function priceLine(product: Product, quantity: number, selected: string[]): OrderLine {
  if (!product.available) throw new PricingError(`${product.name} is currently unavailable`);
  const chosen = new Set(selected);
  if (chosen.size !== selected.length) throw new PricingError("Duplicate modifier");

  let unit = product.priceCents;
  const labels: OrderLine["modifiers"] = [];
  let matched = 0;
  for (const group of product.modifiers) {
    const picks = group.options.filter((o) => chosen.has(`${group.id}:${o.id}`));
    if (group.required && picks.length === 0) throw new PricingError(`${product.name}: choose ${group.name}`);
    if (!group.multi && picks.length > 1) throw new PricingError(`${product.name}: only one ${group.name}`);
    for (const o of picks) {
      unit += o.priceDeltaCents;
      labels.push({ key: `${group.id}:${o.id}`, label: o.name });
      matched++;
    }
  }
  if (matched !== chosen.size) throw new PricingError(`${product.name}: unknown modifier`);
  return { productId: product.id, name: product.name, quantity, unitPriceCents: unit, modifiers: labels };
}

export const orderTotal = (lines: OrderLine[]) => lines.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);

export const formatMoney = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
