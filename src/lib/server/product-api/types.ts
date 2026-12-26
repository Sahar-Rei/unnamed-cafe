import type { Product, ProductSource } from "../../shared/types";

export interface ProductApiProvider {
  readonly source: ProductSource;
  listProducts(): Promise<Product[]>;
  getProduct(id: string): Promise<Product | null>;
  /** Throws for read-only sources. */
  upsertProduct(product: Product & { costCents?: number }): Promise<void>;
  toggleAvailability(id: string, available: boolean): Promise<void>;
}
