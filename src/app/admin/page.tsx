"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button, card, ErrorText, input, Table } from "@/components/ui";
import { api, apiFetch } from "@/lib/client/api";
import { formatMoney } from "@/lib/shared/pricing";
import type { Analytics } from "@/lib/server/analytics";

// Validated for colour-vision deficiency; the table below the charts covers low contrast.
const BLUE = "#2a78d6", ORANGE = "#eb6834", AQUA = "#1baf7a";
const iso = (d: Date) => d.toISOString().slice(0, 10);
const money = (v: unknown) => formatMoney(Number(v));

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className={card}><p className="text-xs text-stone-500">{label}</p><p className="text-xl font-bold">{value}</p></div>
);

export default function AnalyticsPage() {
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 90 * 86_400_000)));
  const [to, setTo] = useState(() => iso(new Date()));
  const [cost, setCost] = useState({ type: "cost_supplier", amount: "", memo: "" });
  const client = useQueryClient();
  const query = `from=${from}&to=${to}`;
  const { data, error } = useQuery({ queryKey: ["analytics", from, to], queryFn: () => api<Analytics>(`/api/admin/analytics?${query}`) });

  const addCost = useMutation({
    mutationFn: () => api("/api/admin/costs", { method: "POST", json: { type: cost.type, memo: cost.memo, amountCents: Math.round(Number(cost.amount) * 100) } }),
    onSuccess: () => { setCost({ ...cost, amount: "", memo: "" }); return client.invalidateQueries({ queryKey: ["analytics"] }); },
  });
  const download = useMutation({
    mutationFn: async (kind: "ledger" | "claims") => {
      const blob = await (await apiFetch(`/api/admin/analytics?${query}&export=${kind}`)).blob();
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${kind}_${from}_${to}.csv` });
      a.click();
      URL.revokeObjectURL(a.href);
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm">From <input type="date" className={input} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="text-sm">To <input type="date" className={input} value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <Button variant="ghost" onClick={() => download.mutate("ledger")}>Export ledger CSV</Button>
        <Button variant="ghost" onClick={() => download.mutate("claims")}>Export claims CSV</Button>
      </div>
      <ErrorText error={error ?? download.error} />
      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Revenue (gross demo sales)" value={formatMoney(data.revenue)} />
            <Stat label="Total costs" value={formatMoney(data.totalCosts)} />
            <Stat label="Net margin" value={formatMoney(data.netMargin)} />
          </div>
          <h2 className="font-bold">Costs</h2>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {Object.entries(data.costs).map(([k, v]) => <Stat key={k} label={k === "cogs" ? "Ingredients / COGS" : k} value={formatMoney(v)} />)}
          </div>
          <h2 className="font-bold">Credits</h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <Stat label="Issued" value={formatMoney(data.credits.issued)} />
            <Stat label="Redeemed (net)" value={formatMoney(data.credits.redeemed)} />
            <Stat label="Revoked" value={formatMoney(data.credits.revoked)} />
            <Stat label="Outstanding liability (today)" value={formatMoney(data.credits.outstanding)} />
          </div>
          <h2 className="font-bold">Claims & payouts</h2>
          <div className="grid gap-3 sm:grid-cols-5">
            {Object.entries(data.claims).map(([k, v]) => <Stat key={k} label={`${k} (${v.count})`} value={formatMoney(v.amount)} />)}
            <Stat label="Net claimable (pending + approved)" value={formatMoney(data.netClaimable)} />
          </div>
          <div className={card}>
            <h2 className="mb-2 font-bold">Revenue, costs and net margin by day (UTC)</h2>
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={data.series}>
                <CartesianGrid stroke="#e7e5e4" vertical={false} />
                <XAxis dataKey="date" fontSize={12} /><YAxis tickFormatter={money} fontSize={12} width={80} />
                <Tooltip formatter={money} /><Legend />
                <Line dataKey="revenue" name="Revenue" stroke={BLUE} strokeWidth={2} dot={false} />
                <Line dataKey="costs" name="Costs" stroke={ORANGE} strokeWidth={2} dot={false} />
                <Line dataKey="net" name="Net" stroke={AQUA} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className={card}>
            <h2 className="mb-2 font-bold">Claims requested and paid</h2>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.series}>
                <CartesianGrid stroke="#e7e5e4" vertical={false} />
                <XAxis dataKey="date" fontSize={12} /><YAxis tickFormatter={money} fontSize={12} width={80} />
                <Tooltip formatter={money} /><Legend />
                <Bar dataKey="claimed" name="Requested" fill={BLUE} radius={[4, 4, 0, 0]} />
                <Bar dataKey="paid" name="Paid" fill={ORANGE} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details>
            <summary className="cursor-pointer text-sm">Show daily figures as a table</summary>
            <Table head={["Date", "Revenue", "Costs", "Net", "Requested", "Paid"]}>
              {data.series.map((d) => <tr key={d.date}><td>{d.date}</td>{[d.revenue, d.costs, d.net, d.claimed, d.paid].map((v, i) => <td key={i}>{formatMoney(v)}</td>)}</tr>)}
            </Table>
          </details>
        </>
      )}
      <div className={`${card} flex flex-wrap items-center gap-2`}>
        <strong className="text-sm">Record a demo cost</strong>
        <select aria-label="Cost type" className={input} value={cost.type} onChange={(e) => setCost({ ...cost, type: e.target.value })}>
          <option value="cost_supplier">Supplier bill</option><option value="cost_overhead">Overhead</option><option value="chargeback">Chargeback</option>
        </select>
        <input aria-label="Amount" className={input} type="number" min="0.01" step="0.01" placeholder="USD" value={cost.amount} onChange={(e) => setCost({ ...cost, amount: e.target.value })} />
        <input aria-label="Memo" className={input} placeholder="Memo" value={cost.memo} onChange={(e) => setCost({ ...cost, memo: e.target.value })} />
        <Button disabled={!cost.amount || cost.memo.length < 3 || addCost.isPending} onClick={() => addCost.mutate()}>Add</Button>
        <ErrorText error={addCost.error} />
      </div>
    </div>
  );
}
