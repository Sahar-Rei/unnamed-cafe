/** Catalog management through whichever adapter is active. */
import { UpsertProductSchema } from "@/lib/shared/schemas";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { body, withRole } from "@/lib/server/http";
import { InternalProvider } from "@/lib/server/product-api/providers";

/** The internal info-base, even when another source is active (it is the fallback). */
export const GET = withRole(["admin"], async () => ({
  products: await new InternalProvider(adminDb()).listProducts(),
}));

export const POST = withRole(["admin"], async ({ req, user }) => {
  const product = await body(req, UpsertProductSchema);
  const db = adminDb();
  await new InternalProvider(db).upsertProduct(product);
  await db.collection("audit_logs").add({
    actorUid: user.uid, actorEmail: user.email, action: "product.upsert", target: product.id,
    details: { priceCents: product.priceCents }, createdAt: new Date().toISOString(),
  });
});
