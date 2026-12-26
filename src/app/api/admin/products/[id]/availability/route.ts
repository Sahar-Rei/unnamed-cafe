import { z } from "zod";
import { Id } from "@/lib/shared/schemas";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { body, withRole } from "@/lib/server/http";
import { getCatalog, InternalProvider, makeProvider, readConfig } from "@/lib/server/product-api/providers";

export const PATCH = withRole(["admin"], async ({ req, user, params }) => {
  const id = Id.parse(params.id);
  const { available } = await body(req, z.object({ available: z.boolean() }));
  const db = adminDb();
  // While the fallback menu is being served, the toggle has to apply to that menu.
  const { degraded } = await getCatalog(db);
  const provider = degraded ? new InternalProvider(db) : makeProvider(db, await readConfig(db));
  await provider.toggleAvailability(id, available);
  await db.collection("audit_logs").add({
    actorUid: user.uid, actorEmail: user.email, action: "product.availability", target: id,
    details: { available }, createdAt: new Date().toISOString(),
  });
});
