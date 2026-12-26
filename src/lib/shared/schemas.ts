import { z } from "zod";
import { ROLES } from "./types";

/** Safe as a Firestore document id (no slashes, not "." or ".."). */
export const Id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/);
const Cents = z.number().int().min(0).max(10_000_000);

export const ProductSchema = z.object({
  id: Id,
  name: z.string().trim().min(1).max(120),
  description: z.string().max(1000).default(""),
  category: z.string().trim().min(1).max(60),
  priceCents: Cents,
  imageUrl: z.url({ protocol: /^https$/ }).nullable().default(null),
  available: z.boolean().default(true),
  featured: z.boolean().default(false),
  dietary: z.array(z.string().max(30)).max(10).default([]),
  modifiers: z.array(z.object({
    id: Id,
    name: z.string().min(1).max(60),
    required: z.boolean().default(false),
    multi: z.boolean().default(false),
    options: z.array(z.object({ id: Id, name: z.string().min(1).max(60), priceDeltaCents: Cents })).min(1).max(20),
  })).max(8).default([]),
});

export const UpsertProductSchema = ProductSchema.extend({ costCents: Cents.optional() });

export const CheckoutSchema = z.object({
  items: z.array(z.object({
    productId: Id,
    quantity: z.number().int().min(1).max(20),
    modifiers: z.array(z.string().max(201)).max(20).default([]),
  })).min(1).max(30),
  method: z.enum(["card", "wallet", "split"]),
  /** Only used for split payments. */
  walletCents: Cents.default(0),
  /** DEMO ONLY: we never accept real card numbers, just a scenario name. */
  testCard: z.enum(["success", "decline", "delayed"]).default("success"),
  note: z.string().max(300).default(""),
});
export type CheckoutInput = z.infer<typeof CheckoutSchema>;

export const CreateClaimSchema = z.object({
  orderId: Id,
  type: z.enum(["refund", "credit", "payout"]),
  amountCents: Cents.min(1),
  reason: z.string().trim().min(10).max(500),
});

export const ReviewClaimSchema = z.object({
  action: z.enum(["approve", "reject", "settle"]),
  notes: z.string().trim().min(5).max(500),
});

export const UpdateUserSchema = z.object({
  role: z.enum(ROLES).optional(),
  disabled: z.boolean().optional(),
  shift: z.enum(["off", "morning", "afternoon", "evening"]).optional(),
}).refine((v) => Object.values(v).some((x) => x !== undefined), "Nothing to update");

export const AdjustCreditSchema = z.object({
  deltaCents: z.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0, "Delta cannot be zero"),
  reason: z.string().trim().min(5).max(300),
});

export const CostSchema = z.object({
  type: z.enum(["cost_supplier", "cost_overhead", "chargeback"]),
  amountCents: Cents.min(1),
  memo: z.string().trim().min(3).max(200),
});

export const StaffOrderSchema = z.object({ status: z.enum(["preparing", "ready", "completed"]) });
export const ReasonSchema = z.object({ reason: z.string().trim().min(5).max(300) });

/* ---------- Product API configuration ---------- */

const Path = z.string().max(120).regex(/^[A-Za-z0-9_.-]*$/, "Use dot paths such as data.items");

export const FieldMapSchema = z.object({
  id: Path.min(1),
  name: Path.min(1),
  price: Path.min(1),
  category: Path.min(1),
  description: Path.default(""),
  imageUrl: Path.default(""),
  available: Path.default(""),
  featured: Path.default(""),
  dietary: Path.default(""),
});

export const ExternalConfigSchema = z.object({
  baseUrl: z.url({ protocol: /^https?$/ }),
  listPath: z.string().max(200).default(""),
  method: z.enum(["GET", "POST"]).default("GET"),
  authHeaderName: z.string().regex(/^(?!host$)[A-Za-z0-9-]{0,60}$/i).default(""),
  /** Name of a server env var. The prefix stops admins from exfiltrating other server secrets. */
  authEnvRef: z.string().regex(/^(PRODUCT_API_SECRET_[A-Z0-9_]+)?$/, "Must start with PRODUCT_API_SECRET_").default(""),
  itemsPath: Path.default(""),
  priceUnit: z.enum(["major", "minor"]).default("major"),
  fieldMap: FieldMapSchema,
});
export type ExternalConfig = z.infer<typeof ExternalConfigSchema>;

export const ProductApiConfigSchema = z.object({
  source: z.enum(["internal", "external", "mock"]),
  fallbackToInternal: z.boolean().default(true),
  external: ExternalConfigSchema.nullable().default(null),
}).refine((c) => c.source !== "external" || c.external !== null, "External settings are required");
export type ProductApiConfig = z.infer<typeof ProductApiConfigSchema>;
