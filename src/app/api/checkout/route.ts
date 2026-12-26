import { CheckoutSchema } from "@/lib/shared/schemas";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { body, withRole } from "@/lib/server/http";
import { checkout } from "@/lib/server/payments";
import { getCatalog, getCosts } from "@/lib/server/product-api/providers";

export const POST = withRole(["client"], async ({ req, user }) => {
  const input = await body(req, CheckoutSchema);
  const db = adminDb();
  const order = await checkout(db, {
    uid: user.uid,
    idempotencyKey: req.headers.get("idempotency-key") ?? "",
    input,
    loadProducts: async () => {
      const [catalog, costs] = await Promise.all([getCatalog(db), getCosts(db)]);
      return { products: catalog.products, costs };
    },
  });
  return { order };
});
