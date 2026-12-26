/** Simulated processor webhook, authenticated by HMAC instead of a user session. */
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { Id } from "@/lib/shared/schemas";
import { AppError } from "@/lib/server/errors";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { handle } from "@/lib/server/http";
import { applyPaymentResult, refundOrder } from "@/lib/server/payments";

const Event = z.object({
  eventId: Id, orderId: Id,
  status: z.enum(["succeeded", "failed", "refunded"]),
  sentAt: z.number(),
});

export const POST = (req: Request) => handle(async () => {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || secret.length < 16) throw new AppError(503, "Webhook is not configured");
  const raw = await req.text();
  const expected = createHmac("sha256", secret).update(raw).digest();
  const given = Buffer.from(req.headers.get("x-demo-signature") ?? "", "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new AppError(401, "Bad signature");

  let json: unknown;
  try { json = JSON.parse(raw); } catch { throw new AppError(400, "Body must be JSON"); }
  const event = Event.parse(json);
  if (Math.abs(Date.now() - event.sentAt) > 5 * 60_000) throw new AppError(401, "Stale event");

  const db = adminDb();
  if (event.status === "refunded") {
    await refundOrder(db, event.orderId, { uid: "system", email: "demo-processor" }, "Processor refund", "webhook");
  } else {
    await applyPaymentResult(db, event.eventId, event.orderId, event.status);
  }
  return { received: true };
});
