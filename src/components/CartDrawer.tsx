"use client";
import Link from "next/link";
import { useCart, type CartItem } from "@/lib/client/cart";
import { useProducts } from "@/lib/client/hooks";
import { formatMoney, priceLine } from "@/lib/shared/pricing";
import type { Product } from "@/lib/shared/types";
import { Button } from "./ui";

/** Prices cart items for display. The server recomputes them at checkout. */
export function priceCart(items: CartItem[], products: Product[]) {
  return items.map((item) => {
    const product = products.find((p) => p.id === item.productId);
    try {
      if (!product) throw new Error("No longer on the menu");
      return { item, line: priceLine(product, item.quantity, item.modifiers), problem: null };
    } catch (e) {
      return { item, line: null, problem: (e as Error).message };
    }
  });
}

export function CartDrawer() {
  const { items, open, setOpen, setQuantity } = useCart();
  const { data } = useProducts();
  if (!open) return null;
  const rows = priceCart(items, data?.products ?? []);
  const total = rows.reduce((s, r) => s + (r.line ? r.line.unitPriceCents * r.line.quantity : 0), 0);
  const blocked = rows.some((r) => r.problem);

  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-black/30" onClick={() => setOpen(false)}>
      <aside role="dialog" aria-label="Cart" className="flex h-full w-full max-w-sm flex-col gap-3 overflow-y-auto bg-white p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between"><h2 className="text-lg font-bold">Your cart</h2><Button variant="ghost" onClick={() => setOpen(false)}>Close</Button></div>
        {rows.length === 0 && <p>Your cart is empty.</p>}
        {rows.map(({ item, line, problem }) => (
          <div key={item.key} className="border-b pb-2 text-sm">
            <p className="font-medium">{line?.name ?? item.productId}</p>
            <p className="text-stone-500">{line?.modifiers.map((m) => m.label).join(", ")}</p>
            {problem && <p className="text-red-700">{problem}</p>}
            <div className="mt-1 flex items-center gap-2">
              <Button variant="ghost" aria-label="Decrease" onClick={() => setQuantity(item.key, item.quantity - 1)}>−</Button>
              {item.quantity}
              <Button variant="ghost" aria-label="Increase" onClick={() => setQuantity(item.key, item.quantity + 1)}>+</Button>
              {line && <span className="ml-auto">{formatMoney(line.unitPriceCents * line.quantity)}</span>}
            </div>
          </div>
        ))}
        <p className="mt-auto flex justify-between font-semibold"><span>Total</span><span>{formatMoney(total)}</span></p>
        {rows.length > 0 && !blocked && (
          <Link href="/checkout" onClick={() => setOpen(false)} className="rounded-lg bg-amber-800 p-3 text-center font-medium text-white">Demo checkout</Link>
        )}
      </aside>
    </div>
  );
}
