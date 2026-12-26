import { AdjustCreditSchema, Id } from "@/lib/shared/schemas";
import { AppError } from "@/lib/server/errors";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { body, withRole } from "@/lib/server/http";
import { adjustCredit } from "@/lib/server/users";

export const POST = withRole(["admin"], async ({ req, user, params }) => {
  const { deltaCents, reason } = await body(req, AdjustCreditSchema);
  const key = req.headers.get("idempotency-key") ?? "";
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(key)) throw new AppError(400, "A valid Idempotency-Key header is required");
  return { balanceCents: await adjustCredit(adminDb(), user, Id.parse(params.uid), deltaCents, reason, key) };
});
