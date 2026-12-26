"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client/api";
import type { UserProfile } from "@/lib/shared/types";

export type DirectoryUser = UserProfile & { assignedOrders: number; auth: { lastSignIn: string | null; providers: string[] } | null };

export function useDirectory(group: "staff" | "clients") {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["users", group], queryFn: () => api<{ users: DirectoryUser[] }>(`/api/admin/users?group=${group}`) });
  const refresh = () => client.invalidateQueries({ queryKey: ["users"] });
  const update = useMutation({
    mutationFn: (v: { uid: string; patch: Partial<Pick<UserProfile, "role" | "disabled" | "shift">> }) =>
      api(`/api/admin/users/${v.uid}`, { method: "PATCH", json: v.patch }),
    onSettled: refresh,
  });
  return { list, update, refresh };
}
