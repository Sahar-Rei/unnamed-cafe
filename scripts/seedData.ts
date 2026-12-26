import { MOCK_PRODUCTS } from "../src/lib/server/product-api/mockPreset";
import type { Claim, LedgerEntry, Order, UserProfile } from "../src/lib/shared/types";

export function buildSeed(anchor: string) {
  const at = (day: number, hour = 0) => new Date(Date.parse(anchor) + day * 86_400_000 + hour * 3_600_000).toISOString();
  const docs: [string, Record<string, unknown>][] = [];
  const put = (path: string, data: object) => docs.push([path, data as Record<string, unknown>]);

  const person = (uid: string, name: string, role: UserProfile["role"], shift: UserProfile["shift"] = "off"): UserProfile => ({
    uid, email: `${uid}@example.com`, displayName: name, photoURL: null, role, disabled: false, shift,
    creditBalanceCents: 0, totalSpendCents: 0, orderCount: 0, createdAt: at(-1),
  });
  const users = [
    person("seed-admin", "Demo Manager", "admin"),
    person("seed-staff-1", "Sam Barista", "staff", "morning"),
    person("seed-staff-2", "Lee Baker", "staff", "afternoon"),
    person("seed-client-1", "Alex Client", "client"),
    person("seed-client-2", "Robin Client", "client"),
    person("seed-client-3", "Kim Client", "client"),
  ];
  const clients = users.filter((u) => u.role === "client");

  const products = MOCK_PRODUCTS.map((p) => ({ ...p, id: p.id.replace("demo-", "") }));
  for (const p of products) {
    put(`products/${p.id}`, p);
    put(`product_costs/${p.id}`, { costCents: Math.round(p.priceCents * 0.3) });
  }

  const ledger = (id: string, type: LedgerEntry["type"], amountCents: number, when: string, uid: string | null = null, orderId: string | null = null) =>
    put(`ledger_entries/${id}`, { id, type, amountCents, uid, orderId, memo: "Seed", actorUid: "seed", createdAt: when } satisfies LedgerEntry);

  clients.forEach((c, i) => {
    const credit = 1000 + i * 500;
    c.creditBalanceCents += credit;
    ledger(`seed_promo_${c.uid}`, "credit_issue", credit, at(0), c.uid);
  });

  for (let n = 0; n < 12; n++) {
    const client = clients[n % clients.length];
    const product = products[n % products.length];
    const quantity = 1 + (n % 3);
    const total = product.priceCents * quantity;
    const id = `seed-order-${String(n + 1).padStart(2, "0")}`;
    const when = at(n + 1, n % 6);
    const loyalty = Math.floor(total * 0.05);
    const status: Order["status"] = n === 11 ? "received" : n === 10 ? "preparing" : "completed";
    put(`orders/${id}`, {
      id, uid: client.uid, customerName: client.displayName,
      lines: [{ productId: product.id, name: product.name, quantity, unitPriceCents: product.priceCents, modifiers: [] }],
      totalCents: total, walletCents: 0, cardCents: total, method: "card", testCard: "success",
      paymentStatus: "succeeded", status, assignedStaffId: status === "received" ? null : `seed-staff-${1 + (n % 2)}`,
      receiptNumber: `DEMO-SEED-${n + 1}`, loyaltyEarnedCents: loyalty, compensatedCents: n === 2 ? 200 : 0,
      activeClaimId: n === 8 ? "seed-claim-1" : n === 9 ? "seed-claim-2" : null, note: "", createdAt: when, updatedAt: when,
    } satisfies Order);
    const cost = Math.round(product.priceCents * 0.3) * quantity;
    put(`order_costs/${id}`, { costCents: cost });
    ledger(`${id}_sale`, "sale", total, when, client.uid, id);
    ledger(`${id}_cogs`, "cogs", cost, when, null, id); // no uid: clients must not read costs
    ledger(`${id}_loyalty`, "credit_issue", loyalty, when, client.uid, id);
    client.creditBalanceCents += loyalty;
    client.totalSpendCents += total;
    client.orderCount += 1;
  }

  const claim = (n: number, orderNo: number, status: Claim["status"], type: Claim["type"], amountCents: number) => {
    const client = clients[(orderNo - 1) % clients.length];
    put(`claims/seed-claim-${n}`, {
      id: `seed-claim-${n}`, uid: client.uid, customerName: client.displayName, orderId: `seed-order-${String(orderNo).padStart(2, "0")}`,
      type, amountCents, reason: "Seeded demo claim for review", status,
      reviewerUid: status === "pending" ? null : "seed-admin", reviewerNotes: status === "pending" ? "" : "Seeded review",
      createdAt: at(orderNo + 1), updatedAt: at(orderNo + 2),
    } satisfies Claim);
  };
  claim(1, 9, "pending", "credit", 300);
  claim(2, 10, "approved", "payout", 250);
  claim(3, 3, "paid", "payout", 200);
  claim(4, 4, "rejected", "credit", 150);
  ledger("seed-claim-3_settle", "payout", 200, at(5), clients[2].uid, "seed-order-03");

  ledger("seed_supplier_1", "cost_supplier", 1800, at(2));
  ledger("seed_supplier_2", "cost_supplier", 950, at(9));
  ledger("seed_overhead_1", "cost_overhead", 2500, at(1));

  for (const u of users) put(`users/${u.uid}`, u);
  return { docs, users };
}
