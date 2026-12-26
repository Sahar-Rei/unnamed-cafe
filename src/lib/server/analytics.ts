/** Aggregations over the ledger. Pure functions so they are easy to test. */
import type { Claim, ClaimStatus, LedgerEntry, LedgerType } from "../shared/types";

export function summarize(entries: LedgerEntry[], claims: Claim[], outstandingLiabilityCents: number) {
  const sum: Partial<Record<LedgerType, number>> = {};
  const days = new Map<string, { date: string; revenue: number; costs: number; net: number; claimed: number; paid: number }>();
  const day = (iso: string) => {
    const date = iso.slice(0, 10); // UTC days
    let d = days.get(date);
    if (!d) days.set(date, (d = { date, revenue: 0, costs: 0, net: 0, claimed: 0, paid: 0 }));
    return d;
  };

  for (const e of entries) {
    sum[e.type] = (sum[e.type] ?? 0) + e.amountCents;
    if (e.type === "sale") day(e.createdAt).revenue += e.amountCents;
    if (["refund", "chargeback", "payout", "cogs", "cost_supplier", "cost_overhead"].includes(e.type)) {
      day(e.createdAt).costs += e.amountCents;
    }
  }
  for (const c of claims) {
    day(c.createdAt).claimed += c.amountCents;
    if (c.status === "paid") day(c.updatedAt).paid += c.amountCents;
  }

  const get = (t: LedgerType) => sum[t] ?? 0;
  const revenue = get("sale");
  const costs = {
    cogs: get("cogs"), supplier: get("cost_supplier"), overhead: get("cost_overhead"),
    refunds: get("refund"), chargebacks: get("chargeback"), payouts: get("payout"),
  };
  const totalCosts = Object.values(costs).reduce((a, b) => a + b, 0);
  const byStatus = Object.fromEntries(
    (["pending", "approved", "paid", "rejected"] as ClaimStatus[]).map((s) => {
      const list = claims.filter((c) => c.status === s);
      return [s, { count: list.length, amount: list.reduce((a, c) => a + c.amountCents, 0) }];
    }),
  ) as Record<ClaimStatus, { count: number; amount: number }>;

  return {
    revenue,
    costs,
    totalCosts,
    netMargin: revenue - totalCosts,
    credits: {
      issued: get("credit_issue"),
      redeemed: Math.max(0, get("credit_redeem") - get("credit_reversal")),
      revoked: get("credit_revoke"),
      outstanding: outstandingLiabilityCents,
    },
    claims: byStatus,
    netClaimable: byStatus.pending.amount + byStatus.approved.amount,
    series: [...days.values()]
      .map((d) => ({ ...d, net: d.revenue - d.costs }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}
export type Analytics = ReturnType<typeof summarize>;

/** Quotes every cell and neutralises spreadsheet formula injection. */
export function toCsv(rows: object[], columns: string[]) {
  const cell = (v: unknown) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replaceAll('"', '""')}"`;
  };
  return [columns, ...rows.map((r) => columns.map((c) => (r as Record<string, unknown>)[c]))]
    .map((r) => r.map(cell).join(",")).join("\r\n");
}
