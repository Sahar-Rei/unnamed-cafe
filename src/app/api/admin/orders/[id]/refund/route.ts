import { Id, ReasonSchema } from "@/lib/shared/schemas";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { body, withRole } from "@/lib/server/http";
import { refundOrder } from "@/lib/server/payments";

export const POST = withRole(["admin"], async ({ req, user, params }) => {
  const { reason } = await body(req, ReasonSchema);
  await refundOrder(adminDb(), Id.parse(params.id), user, reason, "admin");
});
