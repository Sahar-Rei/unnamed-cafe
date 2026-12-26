/** The three adapters, plus the catalog service that picks one and applies fallback. */
import type { Firestore } from "firebase-admin/firestore";
import { ProductApiConfigSchema, ProductSchema, type ExternalConfig, type ProductApiConfig } from "../../shared/schemas";
import type { Product, ProductSource } from "../../shared/types";
import { AppError } from "../errors";
import { mapPayload } from "./mapper";
import { MOCK_PRODUCTS } from "./mockPreset";
import { safeFetchJson } from "./safeFetch";
import type { ProductApiProvider } from "./types";

export class InternalProvider implements ProductApiProvider {
  readonly source = "internal";
  constructor(private db: Firestore) {}
  async listProducts() {
    const snap = await this.db.collection("products").get();
    // Validate on the way out too, so one hand-edited document cannot break the storefront.
    return snap.docs.flatMap((d) => {
      const parsed = ProductSchema.safeParse({ ...d.data(), id: d.id });
      return parsed.success ? [parsed.data] : [];
    });
  }
  async getProduct(id: string) {
    return (await this.listProducts()).find((p) => p.id === id) ?? null;
  }
  async upsertProduct({ costCents, ...product }: Product & { costCents?: number }) {
    const batch = this.db.batch();
    batch.set(this.db.collection("products").doc(product.id), product);
    if (costCents !== undefined) batch.set(this.db.collection("product_costs").doc(product.id), { costCents });
    await batch.commit();
  }
  async toggleAvailability(id: string, available: boolean) {
    const ref = this.db.collection("products").doc(id);
    if (!(await ref.get()).exists) throw new AppError(404, "Product not found");
    await ref.update({ available });
  }
}

/** Base for sources we cannot write to: availability is overlaid from Firestore. */
abstract class ReadOnlyProvider implements ProductApiProvider {
  abstract readonly source: ProductSource;
  constructor(protected db: Firestore) {}
  protected abstract fetchAll(): Promise<Product[]>;
  async listProducts() {
    const [products, overrides] = await Promise.all([this.fetchAll(), this.db.collection("product_overrides").get()]);
    const off = new Map(overrides.docs.map((d) => [d.id, d.data().available as boolean]));
    return products.map((p) => ({ ...p, available: off.get(p.id) ?? p.available }));
  }
  async getProduct(id: string) {
    return (await this.listProducts()).find((p) => p.id === id) ?? null;
  }
  async upsertProduct(): Promise<void> {
    throw new AppError(409, "The active product source is read-only");
  }
  async toggleAvailability(id: string, available: boolean) {
    await this.db.collection("product_overrides").doc(id).set({ available });
  }
}

export class MockProvider extends ReadOnlyProvider {
  readonly source = "mock";
  protected async fetchAll() { return MOCK_PRODUCTS; }
}

export async function fetchExternal(config: ExternalConfig) {
  const headers: Record<string, string> = {};
  if (config.authHeaderName && config.authEnvRef) {
    const secret = process.env[config.authEnvRef];
    if (!secret) throw new Error(`Server env var ${config.authEnvRef} is not set`);
    headers[config.authHeaderName] = secret;
  }
  const url = config.listPath
    ? `${config.baseUrl.replace(/\/+$/, "")}/${config.listPath.replace(/^\/+/, "")}`
    : config.baseUrl;
  return mapPayload(await safeFetchJson(url, { method: config.method, headers }), config);
}

export class ExternalProvider extends ReadOnlyProvider {
  readonly source = "external";
  constructor(db: Firestore, private config: ExternalConfig) { super(db); }
  protected async fetchAll() {
    const { products } = await fetchExternal(this.config);
    if (products.length === 0) throw new Error("External source returned no valid products");
    return products;
  }
}

export async function readConfig(db: Firestore): Promise<ProductApiConfig> {
  const snap = await db.collection("system_config").doc("product_api").get();
  const parsed = ProductApiConfigSchema.safeParse(snap.data());
  return parsed.success ? parsed.data : { source: "internal", fallbackToInternal: true, external: null };
}

export function makeProvider(db: Firestore, config: ProductApiConfig): ProductApiProvider {
  if (config.source === "external" && config.external) return new ExternalProvider(db, config.external);
  if (config.source === "mock") return new MockProvider(db);
  return new InternalProvider(db);
}

/** What the storefront and checkout use. */
export async function getCatalog(db: Firestore) {
  const config = await readConfig(db);
  try {
    return { products: await makeProvider(db, config).listProducts(), source: config.source, degraded: false };
  } catch (error) {
    console.error("Product source failed:", error instanceof Error ? error.message : error);
    if (config.source === "external" && config.fallbackToInternal) {
      return { products: await new InternalProvider(db).listProducts(), source: "internal" as ProductSource, degraded: true };
    }
    throw new AppError(503, "The menu is temporarily unavailable");
  }
}

/** Unit costs exist only for items known to the internal catalog; others count as zero. */
export async function getCosts(db: Firestore) {
  const snap = await db.collection("product_costs").get();
  return new Map(snap.docs.map((d) => [d.id, d.data().costCents as number]));
}
