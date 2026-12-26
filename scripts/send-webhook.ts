/** Usage: npm run webhook -- <orderId> <succeeded|failed|refunded> */
import { createHmac, randomUUID } from "node:crypto";

const [orderId, status] = process.argv.slice(2);
const secret = process.env.PAYMENT_WEBHOOK_SECRET;
if (!orderId || !status || !secret) {
  console.error("Need <orderId> <status> and PAYMENT_WEBHOOK_SECRET");
  process.exit(1);
}
const body = JSON.stringify({ eventId: randomUUID(), orderId, status, sentAt: Date.now() });
const res = await fetch(`${process.env.APP_URL ?? "http://localhost:3000"}/api/payments/webhook`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-demo-signature": createHmac("sha256", secret).update(body).digest("hex") },
  body,
});
console.log(res.status, await res.text());
