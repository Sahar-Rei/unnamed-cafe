"use client";
import { createContext, useContext, useEffect, useState } from "react";

export interface CartItem { key: string; productId: string; quantity: number; modifiers: string[] }
interface Cart {
  items: CartItem[];
  open: boolean;
  setOpen: (open: boolean) => void;
  add: (productId: string, modifiers: string[]) => void;
  setQuantity: (key: string, quantity: number) => void;
  clear: () => void;
}
const CartContext = createContext<Cart | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try { setItems(JSON.parse(localStorage.getItem("cart") ?? "[]")); } catch { /* storage unavailable */ }
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) try { localStorage.setItem("cart", JSON.stringify(items)); } catch { /* ignore */ }
  }, [items, ready]);

  const add = (productId: string, modifiers: string[]) => {
    const key = `${productId}|${[...modifiers].sort().join(",")}`;
    setItems((list) => list.some((i) => i.key === key)
      ? list.map((i) => (i.key === key ? { ...i, quantity: Math.min(20, i.quantity + 1) } : i))
      : [...list, { key, productId, modifiers, quantity: 1 }]);
    setOpen(true);
  };
  const setQuantity = (key: string, quantity: number) => setItems((list) =>
    quantity <= 0 ? list.filter((i) => i.key !== key) : list.map((i) => (i.key === key ? { ...i, quantity: Math.min(20, quantity) } : i)));

  return (
    <CartContext.Provider value={{ items, open, setOpen, add, setQuantity, clear: () => setItems([]) }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
