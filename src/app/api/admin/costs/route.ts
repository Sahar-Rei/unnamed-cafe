/** Record demo supplier bills, overhead and chargebacks. */
import { CostSchema } from "@/lib/shared/schemas";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { body, withRole } from "@/lib/server/http";
import { addAudit, addLedger } from "@/lib/server/records";

export const POST = withRole(["admin"], async ({ req, user }) => {
  const input = await body(req, CostSchema);
  const db = adminDb();
  await db.runTransaction(async (tx) => {
    const id = db.collection("ledger_entries").doc().id;
    addLedger(db, tx, { id, ...input, uid: null, orderId: null, actorUid: user.uid });
    addAudit(db, tx, user, "ledger.cost", id, input);
  });
});
