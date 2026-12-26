import { CreateClaimSchema } from "@/lib/shared/schemas";
import { createClaim } from "@/lib/server/claims";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { body, withRole } from "@/lib/server/http";

export const POST = withRole(["client"], async ({ req, user }) => ({
  claim: await createClaim(adminDb(), user.uid, await body(req, CreateClaimSchema)),
}));
