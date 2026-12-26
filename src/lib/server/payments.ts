/**
 * DEMO payment engine. No real money moves and no card data is accepted.
 *
 * State machine:  pending -> succeeded -> refunded
 *                 pending -> failed
 *
 * Wallet credit is deducted when the order is created (a "hold"), inside the same
 * transaction that checks the balance, so concurrent checkouts cannot double-spend.
 */
import { createHash } from "node:crypto";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import type { CheckoutInput } from "../shared/schemas";
import { orderTotal, priceLine, PricingError } from "../shared/pricing";
import type { Order, Product, UserProfile } from "../shared/types";
import { AppError } from "./errors";
import { Actor, addAudit, addLedger, getProfile, now } from "./records";

export const LOYALTY_RATE = 0.05;
const SYSTEM: Actor = { uid: "system", email: "demo-processor" };

const orderRef = (db: Firestore, id: string) => db.collection("orders").doc(id);
const userRef = (db: Firestore, id: string) => db.collection("users").doc(id);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export function splitTender(total: number, input: Pick<CheckoutInput, "method" | "walletCents">) {
  if (input.method === "card") return { walletCents: 0, cardCents: total };
  if (input.method === "wallet") return { walletCents: total, cardCents: 0 };
  if (input.walletCents <= 0 || input.walletCents >= total) {
    throw new AppError(400, "Split amount must be more than zero and less than the total");
  }
  return { walletCents: input.walletCents, cardCents: total - input.walletCents };
}

export interface CheckoutContext {
  uid: string;
  idempotencyKey: string;
  input: CheckoutInput;
  /** Loads prices from the active product source. Called only for new requests. */
  loadProducts: () => Promise<{ products: Product[]; costs: Map<string, number> }>;
}

export async function checkout(db: Firestore, ctx: CheckoutContext): Promise<Order> {
  const { uid, idempotencyKey, input } = ctx;
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)) throw new AppError(400, "A valid Idempotency-Key header is required");

  const keyRef = db.collection("idempotency").doc(sha(`${uid}:${idempotencyKey}`));
  const requestHash = sha(JSON.stringify(input));
  const assertSameRequest = (stored: string) => {
    if (stored !== requestHash) throw new AppError(409, "Idempotency key was already used for a different request");
  };

  // Fast path for replays, so a retry still works if the menu changed in the meantime.
  const seen = await keyRef.get();
  if (seen.exists) {
    assertSameRequest(seen.data()!.requestHash);
    return settleDemo(db, seen.data()!.orderId);
  }

  const { products, costs } = await ctx.loadProducts();
  const byId = new Map(products.map((p) => [p.id, p]));
  let lines;
  try {
    lines = input.items.map((i) => {
      const product = byId.get(i.productId);
      if (!product) throw new PricingError(`Unknown product ${i.productId}`);
      return priceLine(product, i.quantity, i.modifiers);
    });
  } catch (e) {
    if (e instanceof PricingError) throw new AppError(400, e.message);
    throw e;
  }
  const totalCents = orderTotal(lines);
  if (totalCents <= 0) throw new AppError(400, "Order total must be positive");
  const tender = splitTender(totalCents, input);
  const costCents = input.items.reduce((s, i) => s + (costs.get(i.productId) ?? 0) * i.quantity, 0);

  const newOrder = db.collection("orders").doc();
  const orderId = await db.runTransaction(async (tx) => {
    const replay = await tx.get(keyRef);
    if (replay.exists) {
      assertSameRequest(replay.data()!.requestHash);
      return replay.data()!.orderId as string;
    }
    const user = await getProfile(db, tx, uid);
    if (user.creditBalanceCents < tender.walletCents) throw new AppError(409, "Insufficient cafe credits");

    const order: Order = {
      id: newOrder.id, uid, customerName: user.displayName, lines, totalCents, ...tender,
      method: input.method, testCard: input.testCard, paymentStatus: "pending", status: "awaiting_payment",
      assignedStaffId: null, receiptNumber: null, loyaltyEarnedCents: 0, compensatedCents: 0,
      activeClaimId: null, note: input.note, createdAt: now(), updatedAt: now(),
    };
    tx.create(newOrder, order);
    // Costs live apart from orders so staff and clients can never read them.
    tx.create(db.collection("order_costs").doc(newOrder.id), { costCents });
    tx.create(keyRef, { uid, orderId: newOrder.id, requestHash, createdAt: now() });
    if (tender.walletCents > 0) {
      tx.update(userRef(db, uid), { creditBalanceCents: user.creditBalanceCents - tender.walletCents });
      addLedger(db, tx, {
        id: `${newOrder.id}_redeem`, type: "credit_redeem", amountCents: tender.walletCents,
        uid, orderId: newOrder.id, memo: "Credits applied at checkout", actorUid: uid,
      });
    }
    return newOrder.id;
  });

  return settleDemo(db, orderId);
}

/** Plays the role of the payment processor. "delayed" waits for a signed webhook. */
async function settleDemo(db: Firestore, orderId: string): Promise<Order> {
  const order = (await orderRef(db, orderId).get()).data() as Order;
  if (order.paymentStatus !== "pending") return order;
  if (order.cardCents > 0 && order.testCard === "delayed") return order;
  const outcome = order.cardCents > 0 && order.testCard === "decline" ? "failed" : "succeeded";
  return applyPaymentResult(db, `sim_${orderId}`, orderId, outcome);
}

/** Applies a processor result exactly once per eventId. Late or duplicate events are no-ops. */
export async function applyPaymentResult(
  db: Firestore, eventId: string, orderId: string, outcome: "succeeded" | "failed",
): Promise<Order> {
  return db.runTransaction(async (tx) => {
    const eventRef = db.collection("payment_events").doc(eventId);
    const seen = await tx.get(eventRef);
    const snap = await tx.get(orderRef(db, orderId));
    if (!snap.exists) throw new AppError(404, "Order not found");
    const order = snap.data() as Order;
    if (seen.exists || order.paymentStatus !== "pending") return order;

    const user = await getProfile(db, tx, order.uid);
    const costSnap = await tx.get(db.collection("order_costs").doc(orderId));
    const common = { uid: order.uid, orderId, actorUid: SYSTEM.uid };
    let next: Order;

    if (outcome === "succeeded") {
      const loyalty = Math.floor(order.cardCents * LOYALTY_RATE);
      next = {
        ...order, paymentStatus: "succeeded", status: "received", loyaltyEarnedCents: loyalty,
        receiptNumber: `DEMO-${order.createdAt.slice(0, 10).replaceAll("-", "")}-${orderId.slice(-6).toUpperCase()}`,
        updatedAt: now(),
      };
      addLedger(db, tx, { id: `${orderId}_sale`, type: "sale", amountCents: order.totalCents, memo: "Demo sale", ...common });
      addLedger(db, tx, { id: `${orderId}_cogs`, type: "cogs", amountCents: costSnap.data()?.costCents ?? 0, memo: "Cost of goods", ...common, uid: null }); // uid null: clients must not read costs
      addLedger(db, tx, { id: `${orderId}_loyalty`, type: "credit_issue", amountCents: loyalty, memo: "Loyalty reward", ...common });
      tx.update(userRef(db, order.uid), {
        creditBalanceCents: user.creditBalanceCents + loyalty,
        totalSpendCents: user.totalSpendCents + order.totalCents,
        orderCount: user.orderCount + 1,
      });
    } else {
      next = { ...order, paymentStatus: "failed", status: "cancelled", updatedAt: now() };
      addLedger(db, tx, { id: `${orderId}_reversal`, type: "credit_reversal", amountCents: order.walletCents, memo: "Payment failed: credits returned", ...common });
      tx.update(userRef(db, order.uid), { creditBalanceCents: user.creditBalanceCents + order.walletCents });
    }
    tx.create(eventRef, { orderId, outcome, createdAt: now() });
    tx.set(orderRef(db, orderId), next);
    return next;
  });
}

/** Writes a full refund. Callers must finish all their transaction reads first. */
export function writeRefund(db: Firestore, tx: Transaction, order: Order, user: UserProfile, actor: Actor, reason: string) {
  if (order.paymentStatus !== "succeeded") throw new AppError(409, "Only successful payments can be refunded");
  if (order.compensatedCents > 0) throw new AppError(409, "This order was already compensated");

  const restored = user.creditBalanceCents + order.walletCents;
  // Loyalty already spent cannot be clawed back below zero.
  const revoke = Math.min(order.loyaltyEarnedCents, restored);
  const common = { uid: order.uid, orderId: order.id, actorUid: actor.uid, memo: reason };

  addLedger(db, tx, { id: `${order.id}_refund`, type: "refund", amountCents: order.totalCents, ...common });
  addLedger(db, tx, { id: `${order.id}_reversal`, type: "credit_reversal", amountCents: order.walletCents, ...common });
  addLedger(db, tx, { id: `${order.id}_revoke`, type: "credit_revoke", amountCents: revoke, ...common });
  tx.update(userRef(db, order.uid), {
    creditBalanceCents: restored - revoke,
    totalSpendCents: Math.max(0, user.totalSpendCents - order.totalCents),
  });
  tx.update(orderRef(db, order.id), {
    paymentStatus: "refunded",
    status: order.status === "completed" ? "completed" : "cancelled",
    compensatedCents: order.totalCents,
    activeClaimId: null,
    updatedAt: now(),
  });
}

/** Direct refund by an admin or by the simulated processor webhook. */
export async function refundOrder(
  db: Firestore, orderId: string, actor: Actor, reason: string, source: "admin" | "webhook",
): Promise<void> {
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef(db, orderId));
    if (!snap.exists) throw new AppError(404, "Order not found");
    const order = snap.data() as Order;
    if (order.paymentStatus === "refunded") return; // idempotent
    if (source === "admin" && order.activeClaimId) throw new AppError(409, "Resolve the open claim for this order instead");
    const user = await getProfile(db, tx, order.uid);
    writeRefund(db, tx, order, user, actor, reason);
    addAudit(db, tx, actor, "order.refund", orderId, { reason, source });
  });
}
