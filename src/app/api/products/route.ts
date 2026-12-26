/** Public menu. Never includes costs or source configuration. */
import { adminDb } from "@/lib/server/firebaseAdmin";
import { handle } from "@/lib/server/http";
import { getCatalog } from "@/lib/server/product-api/providers";

export const dynamic = "force-dynamic";
export const GET = () => handle(async () => {
  const { products, degraded } = await getCatalog(adminDb());
  return { products, degraded };
});
