import { Id, ReviewClaimSchema } from "@/lib/shared/schemas";
import { reviewClaim } from "@/lib/server/claims";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { body, withRole } from "@/lib/server/http";

export const PATCH = withRole(["admin"], async ({ req, user, params }) => {
  const { action, notes } = await body(req, ReviewClaimSchema);
  return { claim: await reviewClaim(adminDb(), user, Id.parse(params.id), action, notes) };
});
