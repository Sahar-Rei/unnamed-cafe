import { Id, UpdateUserSchema } from "@/lib/shared/schemas";
import { adminAuth, adminDb } from "@/lib/server/firebaseAdmin";
import { body, withRole } from "@/lib/server/http";
import { updateUser } from "@/lib/server/users";

export const PATCH = withRole(["admin"], async ({ req, user, params }) => {
  const uid = Id.parse(params.uid);
  const patch = await body(req, UpdateUserSchema);
  // The profile commits first. Authorization requires claim AND profile to agree, so if the
  // Auth calls below fail the user loses access rather than gaining it. Re-send to retry.
  const next = await updateUser(adminDb(), user, uid, patch);
  if (patch.role !== undefined || patch.disabled !== undefined) {
    await adminAuth().updateUser(uid, { disabled: next.disabled });
    await adminAuth().setCustomUserClaims(uid, { role: next.role });
    // Demotion is already effective (claim and profile must agree); only disabling ends sessions.
    if (next.disabled) await adminAuth().revokeRefreshTokens(uid);
  }
  return { user: next };
});
