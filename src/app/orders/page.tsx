"use client";
import { card, ErrorText, RequireRole } from "@/components/ui";
import { useAuth } from "@/lib/client/auth";
import { useLive } from "@/lib/client/hooks";
import { formatMoney } from "@/lib/shared/pricing";
import type { Order } from "@/lib/shared/types";

const STEPS = ["received", "preparing", "ready", "completed"] as const;

function Orders() {
  const { profile } = useAuth();
  const { data, error } = useLive<Order>("orders", profile!.uid);
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">My orders</h1>
      <ErrorText error={error} />
      {data?.length === 0 && <p>No orders yet.</p>}
      {data?.map((o) => (
        <article key={o.id} className={card}>
          <div className="flex justify-between"><strong>{o.receiptNumber ?? o.id.slice(-6)}</strong><span>{formatMoney(o.totalCents)}</span></div>
          <p className="text-sm">{o.lines.map((l) => `${l.quantity}× ${l.name}`).join(", ")}</p>
          <p className="text-sm text-stone-500">{new Date(o.createdAt).toLocaleString()} · payment {o.paymentStatus}</p>
          {o.status === "cancelled" || o.status === "awaiting_payment"
            ? <p className="text-sm font-medium">{o.status.replace("_", " ")}</p>
            : (
              <ol className="mt-2 flex gap-1 text-xs" aria-label={`Status: ${o.status}`}>
                {STEPS.map((s, i) => (
                  <li key={s} className={`flex-1 rounded p-1 text-center ${i <= STEPS.indexOf(o.status as (typeof STEPS)[number]) ? "bg-emerald-700 text-white" : "bg-stone-200"}`}>{s}</li>
                ))}
              </ol>
            )}
        </article>
      ))}
    </div>
  );
}

export default function Page() {
  return <RequireRole roles={["client"]}><Orders /></RequireRole>;
}
