"use client";
import type { Role } from "@/lib/shared/types";
import { useAuth } from "@/lib/client/auth";

export const card = "rounded-2xl border border-stone-200 bg-white p-4 shadow-sm";
export const input = "rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm";

export function Button({ variant = "primary", className = "", ...props }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) {
  const styles = {
    primary: "bg-amber-800 text-white hover:bg-amber-900",
    ghost: "border border-stone-300 bg-white hover:bg-stone-100",
    danger: "bg-red-700 text-white hover:bg-red-800",
  }[variant];
  return <button type="button" className={`rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50 ${styles} ${className}`} {...props} />;
}

export const ErrorText = ({ error }: { error: Error | string | null | undefined }) =>
  error ? <p role="alert" className="text-sm text-red-700">{typeof error === "string" ? error : error.message}</p> : null;

export function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className={`${card} overflow-x-auto`}>
      <table className="w-full text-left text-sm">
        <thead><tr>{head.map((h) => <th key={h} className="border-b p-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="[&_td]:border-b [&_td]:border-stone-100 [&_td]:p-2 [&_td]:align-top">{children}</tbody>
      </table>
    </div>
  );
}

/** UI routing guard. Convenience only: the API and Firestore rules are the real boundary. */
export function RequireRole({ roles, children }: { roles: Role[]; children: React.ReactNode }) {
  const { profile, loading, signIn, error } = useAuth();
  if (loading) return <p>Loading…</p>;
  if (!profile) {
    return <div className={card}><p className="mb-3">Please sign in to continue.</p><Button onClick={signIn}>Sign in with Google</Button><ErrorText error={error} /></div>;
  }
  if (profile.disabled || !roles.includes(profile.role)) return <p className={card}>You do not have access to this page.</p>;
  return <>{children}</>;
}
