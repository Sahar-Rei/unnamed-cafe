"use client";
import Link from "next/link";
import { RequireRole } from "@/components/ui";

const LINKS = [
  ["/admin", "Analytics"], ["/admin/claims", "Claims & payouts"], ["/admin/orders", "Orders & refunds"],
  ["/admin/staff", "Personnel"], ["/admin/clients", "Clients"], ["/admin/products", "Product API"],
] as const;

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireRole roles={["admin"]}>
      <nav className="flex flex-wrap gap-4 border-b pb-2 text-sm font-medium">
        {LINKS.map(([href, label]) => <Link key={href} href={href} className="hover:underline">{label}</Link>)}
      </nav>
      {children}
    </RequireRole>
  );
}
