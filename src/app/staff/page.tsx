"use client";
import { useMutation } from "@tanstack/react-query";
import { Button, card, ErrorText, RequireRole } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth";
import { useLive, useProducts } from "@/lib/client/hooks";
import type { Order } from "@/lib/shared/types";

const NEXT = { received: "preparing", preparing: "ready", ready: "completed" } as const;

function Board() {
  const { profile } = useAuth();
  const { data, error } = useLive<Order>("orders");
  const menu = useProducts();
  const advance = useMutation({
    mutationFn: (v: { id: string; status: string }) => api(`/api/staff/orders/${v.id}`, { method: "PATCH", json: { status: v.status } }),
  });

  return (
    <div className="space-y-4">
      <div className={card}>Your shift: <strong>{profile!.shift}</strong> (read-only)</div>
      <ErrorText error={error ?? advance.error} />
      <div className="grid gap-4 md:grid-cols-3">
        {(Object.keys(NEXT) as (keyof typeof NEXT)[]).map((column) => (
          <section key={column} className="space-y-2">
            <h2 className="font-bold capitalize">{column}</h2>
            {data?.filter((o) => o.status === column).reverse().map((o) => (
              <article key={o.id} className={card}>
                <p className="font-medium">{o.customerName} · {o.receiptNumber}</p>
                <ul className="text-sm">{o.lines.map((l, i) => <li key={i}>{l.quantity}× {l.name} {l.modifiers.map((m) => m.label).join(", ")}</li>)}</ul>
                {o.note && <p className="text-sm italic">{o.note}</p>}
                <Button className="mt-2" disabled={advance.isPending} onClick={() => advance.mutate({ id: o.id, status: NEXT[column] })}>Mark {NEXT[column]}</Button>
              </article>
            ))}
          </section>
        ))}
      </div>
      <section className={card}>
        <h2 className="font-bold">Menu availability</h2>
        <ul className="grid gap-1 text-sm sm:grid-cols-3">
          {menu.data?.products.map((p) => <li key={p.id}>{p.available ? "✅" : "⛔"} {p.name}</li>)}
        </ul>
      </section>
    </div>
  );
}

export default function Page() {
  return <RequireRole roles={["staff", "admin"]}><Board /></RequireRole>;
}
