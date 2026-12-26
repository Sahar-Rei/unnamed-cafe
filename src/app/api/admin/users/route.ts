/** Staff and client directories, enriched with Google auth metadata. */
import { z } from "zod";
import type { UserProfile } from "@/lib/shared/types";
import { adminAuth, adminDb } from "@/lib/server/firebaseAdmin";
import { withRole } from "@/lib/server/http";

export const GET = withRole(["admin"], async ({ req }) => {
  const group = z.enum(["staff", "clients"]).parse(new URL(req.url).searchParams.get("group"));
  const db = adminDb();
  const snap = await db.collection("users")
    .where("role", "in", group === "staff" ? ["staff", "admin"] : ["client"])
    .limit(500).get();
  const profiles = snap.docs.map((d) => d.data() as UserProfile);

  const meta = new Map<string, { lastSignIn: string | null; providers: string[] }>();
  for (let i = 0; i < profiles.length; i += 100) {
    const { users } = await adminAuth().getUsers(profiles.slice(i, i + 100).map((p) => ({ uid: p.uid })));
    for (const u of users) {
      meta.set(u.uid, { lastSignIn: u.metadata.lastSignInTime ?? null, providers: u.providerData.map((p) => p.providerId) });
    }
  }

  const users = await Promise.all(profiles.map(async (p) => ({
    ...p,
    auth: meta.get(p.uid) ?? null,
    assignedOrders: group === "staff"
      ? (await db.collection("orders").where("assignedStaffId", "==", p.uid).count().get()).data().count
      : 0,
  })));
  return { users };
});
