/** Read / save the active product source. Secrets are never stored, only env var names. */
import { ProductApiConfigSchema } from "@/lib/shared/schemas";
import { AppError } from "@/lib/server/errors";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { body, withRole } from "@/lib/server/http";
import { fetchExternal, readConfig } from "@/lib/server/product-api/providers";
import { addAudit, now } from "@/lib/server/records";

const envRefs = () => Object.keys(process.env).filter((k) => k.startsWith("PRODUCT_API_SECRET_"));

export const GET = withRole(["admin"], async () => ({
  config: await readConfig(adminDb()),
  availableEnvRefs: envRefs(), // names only, never values
}));

export const PUT = withRole(["admin"], async ({ req, user }) => {
  const config = await body(req, ProductApiConfigSchema);
  // Saving an external source requires a live test that yields at least one valid product.
  if (config.source === "external") {
    const result = await fetchExternal(config.external!).catch((e: Error) => {
      throw new AppError(422, `Connection test failed: ${e.message}`);
    });
    if (result.products.length === 0) throw new AppError(422, "No valid products with this mapping");
  }
  const db = adminDb();
  await db.runTransaction(async (tx) => {
    tx.set(db.collection("system_config").doc("product_api"), { ...config, updatedAt: now(), updatedBy: user.uid });
    addAudit(db, tx, user, "product_api.update", "system_config/product_api", { source: config.source });
  });
});
