"use client";
import Link from "next/link";
import { useAuth } from "@/lib/client/auth";
import { useCart } from "@/lib/client/cart";
import { formatMoney } from "@/lib/shared/pricing";
import { Button } from "./ui";

export function Nav() {
  const { profile, loading, signIn, logOut, error } = useAuth();
  const { items, setOpen } = useCart();
  const count = items.reduce((s, i) => s + i.quantity, 0);
  return (
    <header className="border-b border-stone-200 bg-white">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 p-4 text-sm">
        <Link href="/" className="text-lg font-bold text-amber-900">☕ Cafe</Link>
        <Link href="/">Menu</Link>
        {profile?.role === "client" && <><Link href="/orders">My orders</Link><Link href="/account">Credits & claims</Link></>}
        {(profile?.role === "staff" || profile?.role === "admin") && <Link href="/staff">Order board</Link>}
        {profile?.role === "admin" && <Link href="/admin">Admin</Link>}
        <span className="ml-auto flex items-center gap-3">
          <Button variant="ghost" onClick={() => setOpen(true)}>Cart ({count})</Button>
          {profile ? (
            <>
              <span>{profile.displayName} · {profile.role === "client" ? formatMoney(profile.creditBalanceCents) : profile.role}</span>
              <Button variant="ghost" onClick={logOut}>Sign out</Button>
            </>
          ) : <Button onClick={signIn} disabled={loading}>Sign in with Google</Button>}
        </span>
      </nav>
      {error && <p role="alert" className="bg-red-50 p-2 text-center text-sm text-red-700">{error}</p>}
    </header>
  );
}
