/** Server middleware: authentication, RBAC and error handling for every route handler. */
import "server-only";
import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import type { Role, UserProfile } from "../shared/types";
import { AppError } from "./errors";
import { adminAuth, adminDb } from "./firebaseAdmin";
import type { Identity } from "./users";

export async function verifyRequest(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new AppError(401, "Sign in required");
  try {
    // checkRevoked: disabled users and revoked sessions are rejected immediately.
    return await adminAuth().verifyIdToken(token, true);
  } catch {
    throw new AppError(401, "Invalid or expired session");
  }
}

export const toIdentity = (t: Awaited<ReturnType<typeof verifyRequest>>): Identity => ({
  uid: t.uid,
  email: t.email,
  emailVerified: t.email_verified === true,
  signInProvider: t.firebase.sign_in_provider,
  name: t.name,
  picture: t.picture,
});

export interface Ctx { req: Request; user: UserProfile; params: Record<string, string> }
type RouteArgs = { params: Promise<Record<string, string>> };

/**
 * A request is allowed only if BOTH the token's custom claim and the stored profile
 * grant the role. A stale token after a demotion is therefore useless.
 */
export function withRole(roles: readonly Role[], handler: (ctx: Ctx) => Promise<unknown>) {
  return (req: Request, args: RouteArgs) => handle(async () => {
    const token = await verifyRequest(req);
    const user = (await adminDb().collection("users").doc(token.uid).get()).data() as UserProfile | undefined;
    if (!user || user.disabled) throw new AppError(403, "Account is not active");
    if (token.role !== user.role) throw new AppError(403, "Session is out of date. Refresh and try again.");
    if (!roles.includes(user.role)) throw new AppError(403, "You do not have access to this");
    return handler({ req, user, params: (await args?.params) ?? {} });
  });
}

export async function handle(fn: () => Promise<unknown>): Promise<Response> {
  try {
    const result = await fn();
    return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError) {
      const i = e.issues[0];
      return NextResponse.json({ error: `${i.path.join(".") || "input"}: ${i.message}` }, { status: 400 });
    }
    console.error(e);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}

export async function body<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try { json = await req.json(); } catch { throw new AppError(400, "Body must be JSON"); }
  return schema.parse(json);
}
