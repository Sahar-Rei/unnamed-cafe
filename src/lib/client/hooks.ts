"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { collection, onSnapshot, orderBy, query, where, limit, type QueryConstraint } from "firebase/firestore";
import { useEffect, useState } from "react";
import type { Product } from "@/lib/shared/types";
import { api } from "./api";
import { firebase } from "./firebase";

export const useProducts = () => useQuery({
  queryKey: ["products"],
  queryFn: () => api<{ products: Product[]; degraded: boolean }>("/api/products"),
  refetchInterval: 30_000,
});

/**
 * Live Firestore query feeding the TanStack cache. `uid` restricts to the owner
 * (required by security rules for clients).
 */
export function useLive<T>(name: "orders" | "claims" | "ledger_entries", uid?: string, enabled = true) {
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const key = ["live", name, uid ?? "all"];

  useEffect(() => {
    if (!enabled) return;
    const constraints: QueryConstraint[] = [orderBy("createdAt", "desc"), limit(100)];
    if (uid) constraints.unshift(where("uid", "==", uid));
    return onSnapshot(
      query(collection(firebase().db, name), ...constraints),
      (snap) => { setError(null); client.setQueryData(["live", name, uid ?? "all"], snap.docs.map((d) => d.data())); },
      (e) => setError(e.message),
    );
  }, [client, name, uid, enabled]);

  const { data } = useQuery<T[]>({ queryKey: key, queryFn: () => [], enabled: false });
  return { data, error };
}
