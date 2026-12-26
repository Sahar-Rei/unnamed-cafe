"use client";
import { useState } from "react";
import { useCart } from "@/lib/client/cart";
import { formatMoney, priceLine } from "@/lib/shared/pricing";
import type { Product } from "@/lib/shared/types";
import { Button, card } from "./ui";

export function ProductCard({ product }: { product: Product }) {
  const { add } = useCart();
  // Pre-select the first option of every required group.
  const [selected, setSelected] = useState<string[]>(() =>
    product.modifiers.filter((g) => g.required).map((g) => `${g.id}:${g.options[0].id}`));

  const toggle = (groupId: string, key: string, multi: boolean, required: boolean) => setSelected((list) => {
    if (list.includes(key)) return required && !multi ? list : list.filter((k) => k !== key);
    return [...(multi ? list : list.filter((k) => !k.startsWith(`${groupId}:`))), key];
  });

  let price = product.priceCents;
  try { price = priceLine(product, 1, selected).unitPriceCents; } catch { /* unavailable */ }

  return (
    <article className={`${card} flex flex-col gap-2 ${product.available ? "" : "opacity-60"}`}>
      {product.imageUrl && (
        // External image hosts are configurable at runtime, so next/image allow-lists do not fit here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.imageUrl} alt="" className="h-40 w-full rounded-xl object-cover" referrerPolicy="no-referrer" />
      )}
      <div className="flex justify-between gap-2"><h3 className="font-semibold">{product.name}</h3><span>{formatMoney(price)}</span></div>
      <p className="text-sm text-stone-600">{product.description}</p>
      <p className="text-xs text-emerald-800">{product.dietary.join(" · ")}</p>
      {product.modifiers.map((g) => (
        <fieldset key={g.id} className="text-sm">
          <legend className="font-medium">{g.name}</legend>
          <div className="flex flex-wrap gap-2 pt-1">
            {g.options.map((o) => {
              const key = `${g.id}:${o.id}`;
              const on = selected.includes(key);
              return (
                <button key={o.id} type="button" aria-pressed={on} onClick={() => toggle(g.id, key, g.multi, g.required)}
                  className={`rounded-full border px-3 py-1 ${on ? "border-amber-800 bg-amber-100" : "border-stone-300"}`}>
                  {o.name}{o.priceDeltaCents ? ` +${formatMoney(o.priceDeltaCents)}` : ""}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <Button className="mt-auto" disabled={!product.available} onClick={() => add(product.id, selected)}>
        {product.available ? "Add to cart" : "Sold out"}
      </Button>
    </article>
  );
}
