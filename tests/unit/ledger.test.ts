import { describe, expect, it } from "vitest";
import { createClaim, reviewClaim } from "../../src/lib/server/claims";
import { applyPaymentResult, checkout, refundOrder } from "../../src/lib/server/payments";
import { adjustCredit, provisionUser, updateUser, type Identity } from "../../src/lib/server/users";
import { summarize } from "../../src/lib/server/analytics";
import { MOCK_PRODUCTS } from "../../src/lib/server/product-api/mockPreset";
import { CheckoutSchema } from "../../src/lib/shared/schemas";
import type { Claim, LedgerEntry, UserProfile } from "../../src/lib/shared/types";
import { fakeFirestore } from "../fakeFirestore";
import { buildSeed } from "../../scripts/seedData";

const admin = { uid: "boss", email: "boss@example.com" };
const user = (uid: string, over: Partial<UserProfile> = {}): UserProfile => ({
  uid, email: `${uid}@example.com`, displayName: uid, photoURL: null, role: "client", disabled: false, shift: "off",
  creditBalanceCents: 0, totalSpendCents: 0, orderCount: 0, createdAt: "2026-01-01T00:00:00.000Z", ...over,
});
const setup = (balance = 1000) => fakeFirestore({
  "users/c1": user("c1", { creditBalanceCents: balance }),
  "users/boss": user("boss", { role: "admin" }),
});
const loadProducts = async () => ({ products: MOCK_PRODUCTS, costs: new Map([["demo-brownie", 100]]) });
/** A brownie costs 390. */
const buy = (fake: ReturnType<typeof setup>, over: Record<string, unknown> = {}, key = "key-000000000000001") =>
  checkout(fake.db, {
    uid: "c1", idempotencyKey: key, loadProducts,
    input: CheckoutSchema.parse({ items: [{ productId: "demo-brownie", quantity: 1 }], method: "wallet", ...over }),
  });
const balance = (f: ReturnType<typeof setup>) => (f.store.get("users/c1") as UserProfile).creditBalanceCents;

/** Balance must always equal what the ledger says. */
const ledgerBalance = (f: ReturnType<typeof setup>, opening: number) =>
  (f.all("ledger_entries") as LedgerEntry[]).filter((e) => e.uid === "c1").reduce((s, e) =>
    s + (e.type === "credit_issue" || e.type === "credit_reversal" ? e.amountCents
      : e.type === "credit_redeem" || e.type === "credit_revoke" ? -e.amountCents : 0), opening);

describe("checkout", () => {
  it("is idempotent, including concurrent duplicates", async () => {
    const f = setup();
    const [a, b] = await Promise.all([buy(f), buy(f)]);
    const c = await buy(f);
    expect(new Set([a.id, b.id, c.id]).size).toBe(1);
    expect(f.all("orders")).toHaveLength(1);
    expect(balance(f)).toBe(610);
  });
  it("never writes a cost entry a client could read", async () => {
    const f = setup();
    await buy(f);
    const costs = (f.all("ledger_entries") as LedgerEntry[]).filter((e) => e.type === "cogs");
    expect(costs).toHaveLength(1);
    expect(costs[0].uid).toBeNull();
  });
  it("rejects a reused key with a different payload", async () => {
    const f = setup();
    await buy(f);
    await expect(buy(f, { note: "other" })).rejects.toThrow(/different request/);
  });
  it("cannot double-spend credits concurrently", async () => {
    const f = setup(500);
    const results = await Promise.allSettled([buy(f, {}, "key-aaaaaaaaaaaaaaaa"), buy(f, {}, "key-bbbbbbbbbbbbbbbb")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(balance(f)).toBe(110 + 0);
    expect(balance(f)).toBe(ledgerBalance(f, 500));
  });
  it("returns held credits when the card part is declined", async () => {
    const f = setup();
    const order = await buy(f, { method: "split", walletCents: 100, testCard: "decline" });
    expect(order.paymentStatus).toBe("failed");
    expect(balance(f)).toBe(1000);
    expect(ledgerBalance(f, 1000)).toBe(1000);
  });
  it("leaves delayed payments pending and applies the webhook once", async () => {
    const f = setup();
    const order = await buy(f, { method: "card", testCard: "delayed" });
    expect(order.paymentStatus).toBe("pending");
    await applyPaymentResult(f.db, "evt1", order.id, "succeeded");
    await applyPaymentResult(f.db, "evt1", order.id, "succeeded");
    await applyPaymentResult(f.db, "evt2", order.id, "failed"); // late, ignored
    expect(f.store.get(`orders/${order.id}`)!.paymentStatus).toBe("succeeded");
    expect((f.all("ledger_entries") as LedgerEntry[]).filter((e) => e.type === "sale")).toHaveLength(1);
  });
  it("uses server prices and refuses unavailable items", async () => {
    const f = setup();
    await expect(checkout(f.db, {
      uid: "c1", idempotencyKey: "key-000000000000009",
      input: CheckoutSchema.parse({ items: [{ productId: "demo-brownie", quantity: 1 }], method: "card" }),
      loadProducts: async () => ({ products: MOCK_PRODUCTS.map((p) => ({ ...p, available: false })), costs: new Map() }),
    })).rejects.toThrow(/unavailable/);
  });
});

describe("refunds and claims", () => {
  it("refunds once and restores credits", async () => {
    const f = setup();
    const order = await buy(f, { method: "split", walletCents: 100 });
    await refundOrder(f.db, order.id, admin, "spilled", "admin");
    await refundOrder(f.db, order.id, admin, "spilled", "admin");
    expect(balance(f)).toBe(1000);
    expect(ledgerBalance(f, 1000)).toBe(1000);
  });
  it("runs pending -> approved -> paid and blocks a second compensation", async () => {
    const f = setup();
    const order = await buy(f);
    const claim = await createClaim(f.db, "c1", { orderId: order.id, type: "payout", amountCents: 200, reason: "Cold coffee served" });
    await expect(createClaim(f.db, "c1", { orderId: order.id, type: "credit", amountCents: 1, reason: "again, please" })).rejects.toThrow(/already open/);
    await expect(refundOrder(f.db, order.id, admin, "direct", "admin")).rejects.toThrow(/open claim/);
    await expect(reviewClaim(f.db, admin, claim.id, "settle", "too early")).rejects.toThrow(/Cannot settle/);
    await reviewClaim(f.db, admin, claim.id, "approve", "looks right");
    await reviewClaim(f.db, admin, claim.id, "settle", "paid out");
    await expect(reviewClaim(f.db, admin, claim.id, "settle", "paid twice")).rejects.toThrow(/Cannot settle/);
    await expect(refundOrder(f.db, order.id, admin, "double", "admin")).rejects.toThrow(/already compensated/);
    expect(f.all("audit_logs").map((a) => a.action)).toEqual(["claim.approve", "claim.settle"]);
  });
  it("settles a refund claim", async () => {
    const f = setup();
    const order = await buy(f);
    const claim = await createClaim(f.db, "c1", { orderId: order.id, type: "refund", amountCents: 1, reason: "Wrong order made" });
    expect(claim.amountCents).toBe(390);
    await reviewClaim(f.db, admin, claim.id, "approve", "agreed");
    await reviewClaim(f.db, admin, claim.id, "settle", "refunded");
    expect(balance(f)).toBe(1000);
  });
  it("hides other people's orders", async () => {
    const f = setup();
    const order = await buy(f);
    await expect(createClaim(f.db, "boss", { orderId: order.id, type: "refund", amountCents: 1, reason: "not my order" })).rejects.toThrow(/not found/);
  });
});

describe("accounts", () => {
  const identity: Identity = { uid: "g1", email: "MrSaharGames@gmail.com", emailVerified: true, signInProvider: "google.com" };
  it("bootstraps the admin once", async () => {
    const f = setup();
    expect((await provisionUser(f.db, identity)).role).toBe("admin");
    await provisionUser(f.db, identity);
    expect(f.all("audit_logs")).toHaveLength(1);
  });
  it.each([
    ["unverified email", { emailVerified: false }],
    ["non-Google provider", { signInProvider: "password" }],
    ["look-alike address", { email: "mrsahargames@gmail.co" }],
  ])("does not promote with %s", async (_, over) => {
    expect((await provisionUser(setup().db, { ...identity, ...over })).role).toBe("client");
  });
  it("protects the last admin, even when two admins demote each other at once", async () => {
    const f = fakeFirestore({ "users/a": user("a", { role: "admin" }), "users/b": user("b", { role: "admin" }) });
    const results = await Promise.allSettled([
      updateUser(f.db, { uid: "a", email: "" }, "b", { role: "staff" }),
      updateUser(f.db, { uid: "b", email: "" }, "a", { role: "staff" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(f.all("users").filter((u) => u.role === "admin")).toHaveLength(1);
  });
  it("applies a manual credit adjustment once and never goes negative", async () => {
    const f = setup(100);
    await adjustCredit(f.db, admin, "c1", 50, "goodwill", "req-1");
    await adjustCredit(f.db, admin, "c1", 50, "goodwill", "req-1");
    expect(balance(f)).toBe(150);
    await expect(adjustCredit(f.db, admin, "c1", -500, "too much", "req-2")).rejects.toThrow(/negative/);
  });
});

describe("seed", () => {
  it("is deterministic and its balances match its ledger", () => {
    const a = buildSeed("2026-12-01T09:00:00.000Z");
    expect(a).toEqual(buildSeed("2026-12-01T09:00:00.000Z"));
    const rows = (prefix: string) => a.docs.filter(([p]) => p.startsWith(prefix)).map(([, d]) => d);
    const ledger = rows("ledger_entries/") as unknown as LedgerEntry[];
    for (const u of a.users) {
      const net = ledger.filter((e) => e.uid === u.uid && e.type === "credit_issue").reduce((s, e) => s + e.amountCents, 0);
      expect(u.creditBalanceCents).toBe(net);
    }
    const result = summarize(ledger, rows("claims/") as unknown as Claim[], 0);
    expect(result.netMargin).toBe(result.revenue - result.totalCosts);
    expect(result.netClaimable).toBe(550);
  });
});
