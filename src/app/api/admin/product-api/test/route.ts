/** "Test Connection & Preview Mapping": runs a draft config without saving it. */
import { ExternalConfigSchema } from "@/lib/shared/schemas";
import { body, withRole } from "@/lib/server/http";
import { fetchExternal } from "@/lib/server/product-api/providers";

export const POST = withRole(["admin"], async ({ req }) => {
  const config = await body(req, ExternalConfigSchema);
  try {
    const { products, errors, rejected } = await fetchExternal(config);
    return { ok: products.length > 0, total: products.length, rejected, errors, preview: products.slice(0, 5) };
  } catch (e) {
    return { ok: false, total: 0, rejected: 0, errors: [(e as Error).message], preview: [] };
  }
});
