/** Helpers for append-only records. `create` fails if the id exists, so nothing is silently overwritten. */
import type { Firestore, Transaction } from "firebase-admin/firestore";
import type { LedgerEntry, UserProfile } from "../shared/types";
import { AppError } from "./errors";

export interface Actor { uid: string; email: string }
export const now = () => new Date().toISOString();

export function addLedger(db: Firestore, tx: Transaction, entry: Omit<LedgerEntry, "createdAt">) {
  if (!Number.isInteger(entry.amountCents) || entry.amountCents < 0) throw new AppError(500, "Invalid ledger amount");
  if (entry.amountCents === 0) return;
  tx.create(db.collection("ledger_entries").doc(entry.id), { ...entry, createdAt: now() });
}

export function addAudit(
  db: Firestore, tx: Transaction, actor: Actor, action: string, target: string,
  details: Record<string, unknown> = {}, id?: string,
) {
  const ref = id ? db.collection("audit_logs").doc(id) : db.collection("audit_logs").doc();
  tx.create(ref, { actorUid: actor.uid, actorEmail: actor.email, action, target, details, createdAt: now() });
}

export async function getProfile(db: Firestore, tx: Transaction, uid: string): Promise<UserProfile> {
  const snap = await tx.get(db.collection("users").doc(uid));
  if (!snap.exists) throw new AppError(404, "User not found");
  return snap.data() as UserProfile;
}
