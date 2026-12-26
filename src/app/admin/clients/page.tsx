"use client";
import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import { useDirectory } from "@/components/admin/useDirectory";
import { Button, ErrorText, Table } from "@/components/ui";
import { api } from "@/lib/client/api";
import { formatMoney } from "@/lib/shared/pricing";

export default function Clients() {
  const { list, update, refresh } = useDirectory("clients");
  const key = useRef<{ id: string; key: string } | null>(null);
  const adjust = useMutation({
    mutationFn: (v: { uid: string; deltaCents: number; reason: string }) => {
      // Same adjustment retried after a network error keeps its key.
      const id = JSON.stringify(v);
      if (key.current?.id !== id) key.current = { id, key: crypto.randomUUID() };
      return api(`/api/admin/users/${v.uid}/credits`, { method: "POST", json: { deltaCents: v.deltaCents, reason: v.reason }, idempotencyKey: key.current.key });
    },
    onSuccess: () => { key.current = null; return refresh(); },
  });
  const ask = (uid: string) => {
    const amount = Number(window.prompt("Amount in USD (negative to remove)"));
    const reason = window.prompt("Reason (min 5 characters)");
    if (amount && reason) adjust.mutate({ uid, deltaCents: Math.round(amount * 100), reason });
  };

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Clients</h1>
      <ErrorText error={list.error ?? adjust.error ?? update.error} />
      <Table head={["Client", "Sign-in", "Orders", "Total spend", "Credits", "Actions"]}>
        {list.data?.users.map((u) => (
          <tr key={u.uid}>
            <td>{u.displayName}<p className="text-xs text-stone-500">{u.email}</p></td>
            <td className="text-xs">{u.auth?.providers.join(", ") || "—"}<p>{u.auth?.lastSignIn ?? "never"}</p></td>
            <td>{u.orderCount}</td><td>{formatMoney(u.totalSpendCents)}</td><td>{formatMoney(u.creditBalanceCents)}</td>
            <td className="space-x-1">
              <Button variant="ghost" onClick={() => ask(u.uid)}>Adjust credit</Button>
              <Button variant="ghost" onClick={() => window.confirm(`Make ${u.email} a staff member?`) && update.mutate({ uid: u.uid, patch: { role: "staff" } })}>Make staff</Button>
              <Button variant={u.disabled ? "ghost" : "danger"} onClick={() => update.mutate({ uid: u.uid, patch: { disabled: !u.disabled } })}>{u.disabled ? "Enable" : "Disable"}</Button>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
