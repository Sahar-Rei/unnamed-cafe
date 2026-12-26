import { z } from "zod";
import type { Claim, LedgerEntry } from "@/lib/shared/types";
import { summarize, toCsv } from "@/lib/server/analytics";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { withRole } from "@/lib/server/http";

const Query = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  export: z.enum(["ledger", "claims"]).optional(),
});

export const GET = withRole(["admin"], async ({ req }) => {
  const q = Query.parse(Object.fromEntries(new URL(req.url).searchParams));
  const db = adminDb();
  const range = (name: string) => db.collection(name)
    .where("createdAt", ">=", `${q.from}T00:00:00.000Z`)
    .where("createdAt", "<=", `${q.to}T23:59:59.999Z`)
    .orderBy("createdAt")
    .get();
  const [ledger, claims, holders] = await Promise.all([
    range("ledger_entries"),
    range("claims"),
    db.collection("users").where("creditBalanceCents", ">", 0).get(),
  ]);
  const entries = ledger.docs.map((d) => d.data() as LedgerEntry);
  const claimList = claims.docs.map((d) => d.data() as Claim);

  if (q.export) {
    const csv = q.export === "ledger"
      ? toCsv(entries, ["createdAt", "id", "type", "amountCents", "uid", "orderId", "memo", "actorUid"])
      : toCsv(claimList, ["createdAt", "id", "uid", "orderId", "type", "amountCents", "status", "reason", "reviewerNotes"]);
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${q.export}_${q.from}_${q.to}.csv"`,
      },
    });
  }
  // Liability is a point-in-time figure, so it deliberately ignores the date range.
  const outstanding = holders.docs.reduce((s, d) => s + (d.data().creditBalanceCents as number), 0);
  return summarize(entries, claimList, outstanding);
});
