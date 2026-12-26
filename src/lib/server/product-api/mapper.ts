/** Maps an arbitrary external JSON payload onto the Product DTO. Invalid items are dropped, never passed through. */
import { ProductSchema, type ExternalConfig } from "../../shared/schemas";
import type { Product } from "../../shared/types";

const FORBIDDEN = new Set(["__proto__", "prototype", "constructor"]);

export function readPath(obj: unknown, path: string): unknown {
  if (!path) return obj;
  return path.split(".").reduce<unknown>((cur, key) => {
    if (FORBIDDEN.has(key) || cur === null || typeof cur !== "object" || !Object.hasOwn(cur, key)) return undefined;
    return (cur as Record<string, unknown>)[key];
  }, obj);
}

export function mapPayload(payload: unknown, config: ExternalConfig) {
  const items = readPath(payload, config.itemsPath);
  if (!Array.isArray(items)) throw new Error(`Items path "${config.itemsPath || "(root)"}" did not resolve to an array`);
  if (items.length > 500) throw new Error("Too many items (limit 500)");

  const products: Product[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  const map = config.fieldMap;

  items.forEach((raw, index) => {
    const pick = (path: string) => (path ? readPath(raw, path) : undefined);
    const price = pick(map.price);
    const num = typeof price === "number" ? price : typeof price === "string" && price.trim() ? Number(price) : NaN;
    const dietary = pick(map.dietary);
    const image = pick(map.imageUrl);
    const parsed = ProductSchema.safeParse({
      id: String(pick(map.id) ?? ""),
      name: pick(map.name),
      category: pick(map.category),
      priceCents: Number.isFinite(num) ? Math.round(config.priceUnit === "major" ? num * 100 : num) : undefined,
      description: pick(map.description) ?? "",
      imageUrl: typeof image === "string" && image.startsWith("https://") ? image : null,
      // Missing means available; anything other than a real true/"true" means not.
      available: map.available ? [true, "true", 1].includes(pick(map.available) as never) : true,
      featured: pick(map.featured) === true,
      dietary: Array.isArray(dietary) ? dietary.filter((d) => typeof d === "string") : [],
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      errors.push(`Item ${index}: ${issue.path.join(".")} ${issue.message}`);
    } else if (seen.has(parsed.data.id)) {
      errors.push(`Item ${index}: duplicate id ${parsed.data.id}`);
    } else {
      seen.add(parsed.data.id);
      products.push(parsed.data);
    }
  });
  return { products, errors: errors.slice(0, 20), rejected: items.length - products.length };
}
