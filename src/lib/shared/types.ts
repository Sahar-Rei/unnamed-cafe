/** Domain types shared by server and client. All money is integer cents. All timestamps are ISO-8601 UTC strings. */

export const ROLES = ["admin", "staff", "client"] as const;
export type Role = (typeof ROLES)[number];

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  role: Role;
  disabled: boolean;
  shift: "off" | "morning" | "afternoon" | "evening";
  creditBalanceCents: number;
  totalSpendCents: number;
  orderCount: number;
  createdAt: string;
}

export interface ModifierOption { id: string; name: string; priceDeltaCents: number }
export interface ModifierGroup {
  id: string;
  name: string;
  required: boolean;
  multi: boolean;
  options: ModifierOption[];
}

export interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  priceCents: number;
  imageUrl: string | null;
  available: boolean;
  featured: boolean;
  dietary: string[];
  modifiers: ModifierGroup[];
}

export type ProductSource = "internal" | "external" | "mock";

export type PaymentStatus = "pending" | "succeeded" | "failed" | "refunded";
export type FulfilmentStatus = "awaiting_payment" | "received" | "preparing" | "ready" | "completed" | "cancelled";
export type PaymentMethod = "card" | "wallet" | "split";
export type TestCard = "success" | "decline" | "delayed";

export interface OrderLine {
  productId: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  /** "groupId:optionId" keys plus their human label. */
  modifiers: { key: string; label: string }[];
}

export interface Order {
  id: string;
  uid: string;
  customerName: string;
  lines: OrderLine[];
  totalCents: number;
  walletCents: number;
  cardCents: number;
  method: PaymentMethod;
  testCard: TestCard;
  paymentStatus: PaymentStatus;
  status: FulfilmentStatus;
  assignedStaffId: string | null;
  receiptNumber: string | null;
  loyaltyEarnedCents: number;
  /** Money or credit already given back for this order. Non-zero blocks further compensation. */
  compensatedCents: number;
  activeClaimId: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export type LedgerType =
  | "sale" | "refund" | "chargeback" | "payout"
  | "credit_issue" | "credit_redeem" | "credit_reversal" | "credit_revoke"
  | "cogs" | "cost_supplier" | "cost_overhead";

/** Append-only. `amountCents` is always positive; `type` determines the direction. */
export interface LedgerEntry {
  id: string;
  type: LedgerType;
  amountCents: number;
  uid: string | null;
  orderId: string | null;
  memo: string;
  actorUid: string;
  createdAt: string;
}

export type ClaimType = "refund" | "credit" | "payout";
export type ClaimStatus = "pending" | "approved" | "paid" | "rejected";

export interface Claim {
  id: string;
  uid: string;
  customerName: string;
  orderId: string;
  type: ClaimType;
  amountCents: number;
  reason: string;
  status: ClaimStatus;
  reviewerUid: string | null;
  reviewerNotes: string;
  createdAt: string;
  updatedAt: string;
}
