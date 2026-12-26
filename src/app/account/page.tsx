"use client";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button, card, ErrorText, input, RequireRole, Table } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth";
import { useLive } from "@/lib/client/hooks";
import { formatMoney } from "@/lib/shared/pricing";
import type { Claim, ClaimType, LedgerEntry, Order } from "@/lib/shared/types";

function Account() {
  const { profile } = useAuth();
  const uid = profile!.uid;
  const orders = useLive<Order>("orders", uid);
  const claims = useLive<Claim>("claims", uid);
  const ledger = useLive<LedgerEntry>("ledger_entries", uid);
  const [form, setForm] = useState({ orderId: "", type: "refund" as ClaimType, amount: "", reason: "" });
  const eligible = (orders.data ?? []).filter((o) =>
    o.paymentStatus === "succeeded" && !o.compensatedCents && !o.activeClaimId && Date.now() - Date.parse(o.createdAt) <= 14 * 86_400_000);
  const chosen = eligible.find((o) => o.id === form.orderId);

  const submit = useMutation({
    mutationFn: () => api("/api/claims", {
      method: "POST",
      json: {
        orderId: form.orderId, type: form.type, reason: form.reason,
        amountCents: form.type === "refund" ? chosen!.totalCents : Math.round(Number(form.amount) * 100),
      },
    }),
    onSuccess: () => setForm({ orderId: "", type: "refund", amount: "", reason: "" }),
  });

  return (
    <div className="space-y-4">
      <div className={card}><p className="text-sm">Cafe credit balance</p><p className="text-3xl font-bold">{formatMoney(profile!.creditBalanceCents)}</p></div>
      <div className={`${card} space-y-2`}>
        <h2 className="font-bold">Request a refund, credit or payout (demo)</h2>
        <select aria-label="Order" className={`${input} w-full`} value={form.orderId} onChange={(e) => setForm({ ...form, orderId: e.target.value })}>
          <option value="">Choose an eligible order (last 14 days)</option>
          {eligible.map((o) => <option key={o.id} value={o.id}>{o.receiptNumber} — {formatMoney(o.totalCents)}</option>)}
        </select>
        <select aria-label="Claim type" className={input} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as ClaimType })}>
          <option value="refund">Full refund</option><option value="credit">Cafe credit</option><option value="payout">Money payout</option>
        </select>
        {form.type !== "refund" && <input aria-label="Amount in USD" className={`${input} ml-2`} type="number" min="0.01" step="0.01" placeholder="Amount (USD)" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />}
        <textarea aria-label="Reason" className={`${input} w-full`} placeholder="What happened? (at least 10 characters)" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
        <ErrorText error={submit.error} />
        <Button disabled={!chosen || form.reason.trim().length < 10 || submit.isPending} onClick={() => submit.mutate()}>Submit claim</Button>
      </div>
      <h2 className="font-bold">My claims</h2>
      <ErrorText error={claims.error ?? ledger.error} />
      <Table head={["Date", "Type", "Amount", "Status", "Reviewer notes"]}>
        {claims.data?.map((c) => <tr key={c.id}><td>{c.createdAt.slice(0, 10)}</td><td>{c.type}</td><td>{formatMoney(c.amountCents)}</td><td>{c.status}</td><td>{c.reviewerNotes}</td></tr>)}
      </Table>
      <h2 className="font-bold">Activity</h2>
      <Table head={["Date", "Type", "Amount", "Note"]}>
        {ledger.data?.map((e) => <tr key={e.id}><td>{e.createdAt.slice(0, 10)}</td><td>{e.type.replace("_", " ")}</td><td>{formatMoney(e.amountCents)}</td><td>{e.memo}</td></tr>)}
      </Table>
    </div>
  );
}

export default function Page() {
  return <RequireRole roles={["client"]}><Account /></RequireRole>;
}
