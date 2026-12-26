"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { CartDrawer } from "@/components/CartDrawer";
import { Nav } from "@/components/Nav";
import { AuthProvider } from "@/lib/client/auth";
import { CartProvider } from "@/lib/client/cart";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <CartProvider>
          <Nav />
          <main className="mx-auto max-w-6xl space-y-6 p-4">{children}</main>
          <CartDrawer />
        </CartProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
