/** Called after every sign-in: provisions the profile and mirrors its role into custom claims. */
import { adminAuth, adminDb } from "@/lib/server/firebaseAdmin";
import { handle, toIdentity, verifyRequest } from "@/lib/server/http";
import { provisionUser } from "@/lib/server/users";

export const POST = (req: Request) => handle(async () => {
  const token = await verifyRequest(req);
  const profile = await provisionUser(adminDb(), toIdentity(token));
  const claimsChanged = token.role !== profile.role;
  if (claimsChanged) await adminAuth().setCustomUserClaims(token.uid, { role: profile.role });
  return { profile, claimsChanged };
});
