/** Provisioning, admin bootstrap, role management and manual credit adjustment. */
import type { Firestore } from "firebase-admin/firestore";
import type { Role, UserProfile } from "../shared/types";
import { AppError } from "./errors";
import { Actor, addAudit, addLedger, getProfile, now } from "./records";

export interface Identity {
  uid: string;
  email?: string;
  emailVerified: boolean;
  signInProvider: string;
  name?: string;
  picture?: string;
}

export const bootstrapEmail = () => (process.env.ADMIN_BOOTSTRAP_EMAIL ?? "mrsahargames@gmail.com").toLowerCase();

/** Every condition is checked against the verified ID token, never against client input. */
export const isBootstrapIdentity = (id: Identity) =>
  id.emailVerified && id.signInProvider === "google.com" && id.email?.toLowerCase() === bootstrapEmail();

/**
 * Idempotently ensures users/{uid} exists, promoting the bootstrap account.
 * The profile's role is the source of truth; custom claims are mirrored from it by the caller.
 */
export async function provisionUser(db: Firestore, id: Identity): Promise<UserProfile> {
  return db.runTransaction(async (tx) => {
    const ref = db.collection("users").doc(id.uid);
    const snap = await tx.get(ref);
    const boot = isBootstrapIdentity(id);
    const existing = snap.data() as UserProfile | undefined;
    const profile: UserProfile = existing ?? {
      uid: id.uid,
      email: (id.email ?? "").toLowerCase(),
      displayName: id.name ?? id.email ?? "Guest",
      photoURL: id.picture ?? null,
      role: "client",
      disabled: false,
      shift: "off",
      creditBalanceCents: 0,
      totalSpendCents: 0,
      orderCount: 0,
      createdAt: now(),
    };
    const promote = boot && (profile.role !== "admin" || profile.disabled);
    const next: UserProfile = promote ? { ...profile, role: "admin", disabled: false } : profile;
    if (promote) {
      addAudit(db, tx, { uid: "system", email: "bootstrap" }, "admin.bootstrap", id.uid, { previousRole: profile.role });
    }
    if (!existing || promote) tx.set(ref, next);
    return next;
  });
}

/** Changes role / status / shift with lock-out safeguards. */
export async function updateUser(
  db: Firestore, actor: Actor, uid: string,
  patch: { role?: Role; disabled?: boolean; shift?: UserProfile["shift"] },
): Promise<UserProfile> {
  return db.runTransaction(async (tx) => {
    const target = await getProfile(db, tx, uid);
    const next: UserProfile = {
      ...target,
      role: patch.role ?? target.role,
      disabled: patch.disabled ?? target.disabled,
      shift: patch.shift ?? target.shift,
    };
    const losesAdmin = target.role === "admin" && !target.disabled && (next.role !== "admin" || next.disabled);
    if (uid === actor.uid && (next.role !== target.role || next.disabled !== target.disabled)) {
      throw new AppError(409, "You cannot change your own role or disable yourself");
    }
    if (target.email === bootstrapEmail() && (next.role !== "admin" || next.disabled)) {
      throw new AppError(409, "The bootstrap admin cannot be demoted or disabled");
    }
    if (losesAdmin) {
      // Reading inside the transaction serialises two admins demoting each other.
      const admins = await tx.get(db.collection("users").where("role", "==", "admin"));
      const remaining = admins.docs.filter((d) => d.id !== uid && !d.data().disabled);
      if (remaining.length === 0) throw new AppError(409, "Cannot remove the last active admin");
    }
    tx.set(db.collection("users").doc(uid), next);
    addAudit(db, tx, actor, "user.update", uid, {
      before: { role: target.role, disabled: target.disabled, shift: target.shift }, patch,
    });
    return next;
  });
}

/** `requestId` makes retries safe: the same id can never be applied twice. */
export async function adjustCredit(
  db: Firestore, actor: Actor, uid: string, deltaCents: number, reason: string, requestId: string,
): Promise<number> {
  return db.runTransaction(async (tx) => {
    const entryId = `adj_${requestId}`;
    const prior = await tx.get(db.collection("ledger_entries").doc(entryId));
    const user = await getProfile(db, tx, uid);
    if (prior.exists) return user.creditBalanceCents;
    if (user.role !== "client") throw new AppError(409, "Credits can only be adjusted for clients");
    const balance = user.creditBalanceCents + deltaCents;
    if (balance < 0) throw new AppError(409, "Adjustment would make the balance negative");
    tx.update(db.collection("users").doc(uid), { creditBalanceCents: balance });
    addLedger(db, tx, {
      id: entryId, type: deltaCents > 0 ? "credit_issue" : "credit_revoke",
      amountCents: Math.abs(deltaCents), uid, orderId: null, memo: reason, actorUid: actor.uid,
    });
    addAudit(db, tx, actor, "credit.adjust", uid, { deltaCents, reason });
    return balance;
  });
}
