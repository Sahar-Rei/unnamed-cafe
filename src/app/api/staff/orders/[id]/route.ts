/** Kitchen workflow. Staff can move an order forward but can never touch money fields. */
import { StaffOrderSchema, Id } from "@/lib/shared/schemas";
import type { Order } from "@/lib/shared/types";
import { AppError } from "@/lib/server/errors";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { body, withRole } from "@/lib/server/http";
import { addAudit, now } from "@/lib/server/records";

const PREVIOUS = { preparing: "received", ready: "preparing", completed: "ready" } as const;

export const PATCH = withRole(["staff", "admin"], async ({ req, user, params }) => {
  const id = Id.parse(params.id);
  const { status } = await body(req, StaffOrderSchema);
  const db = adminDb();
  await db.runTransaction(async (tx) => {
    const ref = db.collection("orders").doc(id);
    const order = (await tx.get(ref)).data() as Order | undefined;
    if (!order) throw new AppError(404, "Order not found");
    if (order.paymentStatus !== "succeeded" || order.status !== PREVIOUS[status]) {
      throw new AppError(409, `Order cannot move from ${order.status} to ${status}`);
    }
    tx.update(ref, { status, assignedStaffId: order.assignedStaffId ?? user.uid, updatedAt: now() });
    addAudit(db, tx, user, "order.status", id, { status });
  });
});
