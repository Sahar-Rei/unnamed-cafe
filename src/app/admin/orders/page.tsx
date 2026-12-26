"use client";
import { useMutation } from "@tanstack/react-query";
import { Button, ErrorText, Table } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useLive } from "@/lib/client/hooks";
import { formatMoney } from "@/lib/shared/pricing";
import type { Order } from "@/lib/shared/types";

export default function AdminOrders() {
  const { data, error } = useLive<Order>("orders");
  const refund = useMutation({
    mutationFn: (v: { id: string; reason: string }) => api(`/api/admin/orders/${v.id}/refund`, { method: "POST", json: { reason: v.reason } }),
  });
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Orders & refunds</h1>
      <ErrorText error={error ?? refund.error} />
      <Table head={["Date", "Client", "Total", "Payment", "Fulfilment", ""]}>
        {data?.map((o) => (
          <tr key={o.id}>
            <td>{o.createdAt.slice(0, 10)}</td><td>{o.customerName}</td><td>{formatMoney(o.totalCents)}</td><td>{o.paymentStatus}</td><td>{o.status}</td>
            <td>
              {o.paymentStatus === "succeeded" && !o.compensatedCents && !o.activeClaimId && (
                <Button variant="danger" disabled={refund.isPending} onClick={() => {
                  const reason = window.prompt("Reason for the demo refund (min 5 characters)");
                  if (reason) refund.mutate({ id: o.id, reason });
                }}>Refund</Button>
              )}
              {o.activeClaimId && <span className="text-xs">open claim</span>}
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
