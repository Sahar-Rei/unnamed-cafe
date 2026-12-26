"use client";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState } from "react";
import { priceCart } from "@/components/CartDrawer";
import { Button, card, ErrorText, input, RequireRole } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth";
import { useCart } from "@/lib/client/cart";
import { useProducts } from "@/lib/client/hooks";
import { formatMoney, orderTotal } from "@/lib/shared/pricing";
import type { Order, PaymentMethod, TestCard } from "@/lib/shared/types";

function Checkout() {
  const { profile } = useAuth();
  const { items, clear } = useCart();
  const { data } = useProducts();
  const [method, setMethod] = useState<PaymentMethod>("card");
  const [testCard, setTestCard] = useState<TestCard>("success");
  const [wallet, setWallet] = useState("");
  const [note, setNote] = useState("");
  // One key per distinct request: retries reuse it, edits get a new one.
  const attempt = useRef<{ body: string; key: string } | null>(null);

  const lines = priceCart(items, data?.products ?? []).flatMap((r) => (r.line ? [r.line] : []));
  const total = orderTotal(lines);

  const pay = useMutation({
    mutationFn: () => {
      const payload = {
        items: items.map(({ productId, quantity, modifiers }) => ({ productId, quantity, modifiers })),
        method, testCard, note,
        walletCents: method === "split" ? Math.round(Number(wallet) * 100) : 0,
      };
      const body = JSON.stringify(payload);
      if (attempt.current?.body !== body) attempt.current = { body, key: crypto.randomUUID() };
      return api<{ order: Order }>("/api/checkout", { method: "POST", json: payload, idempotencyKey: attempt.current.key });
    },
    onSuccess: ({ order }) => {
      attempt.current = null;
      if (order.paymentStatus !== "failed") clear();
    },
  });

  const order = pay.data?.order;
  if (order) {
    return (
      <div className={card}>
        <p className="text-xs font-bold text-amber-700">DEMO RECEIPT — NOT A REAL CHARGE</p>
        <h1 className="text-xl font-bold">
          {order.paymentStatus === "succeeded" ? "Payment successful" : order.paymentStatus === "failed" ? "Payment declined" : "Payment pending"}
        </h1>
        {order.receiptNumber && <p>Receipt {order.receiptNumber}</p>}
        <ul className="my-3 text-sm">{order.lines.map((l, i) => <li key={i}>{l.quantity} × {l.name} — {formatMoney(l.quantity * l.unitPriceCents)}</li>)}</ul>
        <p>Total {formatMoney(order.totalCents)} (card {formatMoney(order.cardCents)}, credits {formatMoney(order.walletCents)})</p>
        {order.paymentStatus === "failed"
          ? <Button onClick={() => pay.reset()}>Try again</Button>
          : <Link className="underline" href="/orders">Track your order</Link>}
      </div>
    );
  }

  return (
    <div className={`${card} mx-auto max-w-lg space-y-3`}>
      <p className="rounded bg-yellow-300 p-2 text-center text-sm font-bold">DEMO / SANDBOX CHECKOUT — no real money, never enter card details</p>
      {items.length === 0 && <p>Your cart is empty. <Link href="/" className="underline">Browse the menu</Link></p>}
      {lines.map((l, i) => <p key={i} className="flex justify-between text-sm"><span>{l.quantity} × {l.name}</span><span>{formatMoney(l.unitPriceCents * l.quantity)}</span></p>)}
      <p className="flex justify-between font-bold"><span>Total</span><span>{formatMoney(total)}</span></p>
      <label className="block text-sm">Pay with
        <select className={`${input} mt-1 w-full`} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
          <option value="card">Simulated card</option>
          <option value="wallet">Cafe credits ({formatMoney(profile!.creditBalanceCents)})</option>
          <option value="split">Split: credits + card</option>
        </select>
      </label>
      {method === "split" && (
        <label className="block text-sm">Credits to use (USD)
          <input className={`${input} mt-1 w-full`} type="number" min="0.01" step="0.01" value={wallet} onChange={(e) => setWallet(e.target.value)} />
        </label>
      )}
      {method !== "wallet" && (
        <label className="block text-sm">Test scenario
          <select className={`${input} mt-1 w-full`} value={testCard} onChange={(e) => setTestCard(e.target.value as TestCard)}>
            <option value="success">Card succeeds</option>
            <option value="decline">Card is declined</option>
            <option value="delayed">Stays pending until webhook</option>
          </select>
        </label>
      )}
      <label className="block text-sm">Note<input className={`${input} mt-1 w-full`} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <ErrorText error={pay.error} />
      <Button className="w-full" disabled={pay.isPending || lines.length === 0 || lines.length !== items.length} onClick={() => pay.mutate()}>
        {pay.isPending ? "Processing…" : `Pay ${formatMoney(total)} (demo)`}
      </Button>
    </div>
  );
}

export default function Page() {
  return <RequireRole roles={["client"]}><Checkout /></RequireRole>;
}
