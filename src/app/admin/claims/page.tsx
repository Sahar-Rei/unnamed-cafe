"use client";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button, ErrorText, input, Table } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useLive } from "@/lib/client/hooks";
import { formatMoney } from "@/lib/shared/pricing";
import type { Claim } from "@/lib/shared/types";

export default function ClaimsQueue() {
  const { data, error } = useLive<Claim>("claims");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const review = useMutation({
    mutationFn: (v: { id: string; action: string }) => api(`/api/admin/claims/${v.id}`, { method: "PATCH", json: { action: v.action, notes: notes[v.id] } }),
    onSuccess: (_, v) => setNotes((n) => ({ ...n, [v.id]: "" })),
  });

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Claims & payouts queue (demo)</h1>
      <ErrorText error={error ?? review.error} />
      <Table head={["Date", "Client", "Type", "Amount", "Reason", "Status", "Review"]}>
        {data?.map((c) => {
          const open = c.status === "pending" || c.status === "approved";
          const ready = (notes[c.id]?.trim().length ?? 0) >= 5 && !review.isPending;
          const act = (action: string) => review.mutate({ id: c.id, action });
          return (
            <tr key={c.id}>
              <td>{c.createdAt.slice(0, 10)}</td><td>{c.customerName}</td><td>{c.type}</td><td>{formatMoney(c.amountCents)}</td>
              <td className="max-w-xs">{c.reason}</td><td>{c.status}<p className="text-xs text-stone-500">{c.reviewerNotes}</p></td>
              <td>
                {open && (
                  <div className="space-y-1">
                    <input aria-label="Reviewer notes" className={input} placeholder="Reviewer notes (required)" value={notes[c.id] ?? ""} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })} />
                    <div className="flex gap-1">
                      {c.status === "pending" && <Button disabled={!ready} onClick={() => act("approve")}>Approve</Button>}
                      {c.status === "approved" && <Button disabled={!ready} onClick={() => act("settle")}>Mark paid</Button>}
                      <Button variant="danger" disabled={!ready} onClick={() => act("reject")}>Reject</Button>
                    </div>
                  </div>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
