/** Client claims and the admin payout queue. pending -> approved -> paid, or -> rejected. */
import type { Firestore } from "firebase-admin/firestore";
import type { Claim, ClaimStatus, ClaimType, Order } from "../shared/types";
import { AppError } from "./errors";
import { Actor, addAudit, addLedger, getProfile, now } from "./records";
import { writeRefund } from "./payments";

export const CLAIM_WINDOW_DAYS = 14;

const NEXT: Record<"approve" | "reject" | "settle", { from: ClaimStatus[]; to: ClaimStatus }> = {
  approve: { from: ["pending"], to: "approved" },
  reject: { from: ["pending", "approved"], to: "rejected" },
  settle: { from: ["approved"], to: "paid" },
};

export async function createClaim(
  db: Firestore, uid: string, input: { orderId: string; type: ClaimType; amountCents: number; reason: string },
): Promise<Claim> {
  const ref = db.collection("claims").doc();
  return db.runTransaction(async (tx) => {
    const orderDoc = db.collection("orders").doc(input.orderId);
    const order = (await tx.get(orderDoc)).data() as Order | undefined;
    // Same answer for "missing" and "not yours", so ids cannot be probed.
    if (!order || order.uid !== uid) throw new AppError(404, "Order not found");
    const user = await getProfile(db, tx, uid);
    if (order.paymentStatus !== "succeeded" || order.compensatedCents > 0) throw new AppError(409, "Order is not eligible");
    if (order.activeClaimId) throw new AppError(409, "A claim is already open for this order");
    if (Date.now() - Date.parse(order.createdAt) > CLAIM_WINDOW_DAYS * 86_400_000) {
      throw new AppError(409, `Claims must be made within ${CLAIM_WINDOW_DAYS} days`);
    }
    const amountCents = input.type === "refund" ? order.totalCents : input.amountCents;
    if (amountCents > order.totalCents) throw new AppError(400, "Amount exceeds the order total");

    const claim: Claim = {
      id: ref.id, uid, customerName: user.displayName, orderId: order.id, type: input.type, amountCents,
      reason: input.reason, status: "pending", reviewerUid: null, reviewerNotes: "", createdAt: now(), updatedAt: now(),
    };
    tx.create(ref, claim);
    tx.update(orderDoc, { activeClaimId: ref.id });
    return claim;
  });
}

export async function reviewClaim(
  db: Firestore, actor: Actor, claimId: string, action: keyof typeof NEXT, notes: string,
): Promise<Claim> {
  return db.runTransaction(async (tx) => {
    const ref = db.collection("claims").doc(claimId);
    const claim = (await tx.get(ref)).data() as Claim | undefined;
    if (!claim) throw new AppError(404, "Claim not found");
    const rule = NEXT[action];
    if (!rule.from.includes(claim.status)) throw new AppError(409, `Cannot ${action} a ${claim.status} claim`);
    if (claim.uid === actor.uid) throw new AppError(403, "You cannot review your own claim");

    // All reads before any write (Firestore transaction requirement).
    const orderDoc = db.collection("orders").doc(claim.orderId);
    const order = (await tx.get(orderDoc)).data() as Order;
    const user = await getProfile(db, tx, claim.uid);

    if (action === "settle") {
      if (claim.type === "refund") {
        writeRefund(db, tx, order, user, actor, `Claim ${claim.id}`);
      } else {
        if (order.paymentStatus !== "succeeded" || order.compensatedCents > 0) {
          throw new AppError(409, "Order was already refunded or compensated. Reject this claim.");
        }
        addLedger(db, tx, {
          id: `${claim.id}_settle`, type: claim.type === "credit" ? "credit_issue" : "payout",
          amountCents: claim.amountCents, uid: claim.uid, orderId: claim.orderId,
          memo: `Claim ${claim.id}`, actorUid: actor.uid,
        });
        if (claim.type === "credit") {
          tx.update(db.collection("users").doc(claim.uid), { creditBalanceCents: user.creditBalanceCents + claim.amountCents });
        }
        tx.update(orderDoc, { compensatedCents: claim.amountCents, activeClaimId: null, updatedAt: now() });
      }
    } else if (action === "reject" && order.activeClaimId === claim.id) {
      tx.update(orderDoc, { activeClaimId: null, updatedAt: now() });
    }

    const next: Claim = { ...claim, status: rule.to, reviewerUid: actor.uid, reviewerNotes: notes, updatedAt: now() };
    tx.set(ref, next);
    addAudit(db, tx, actor, `claim.${action}`, claimId, { from: claim.status, to: rule.to, notes, amountCents: claim.amountCents });
    return next;
  });
}
