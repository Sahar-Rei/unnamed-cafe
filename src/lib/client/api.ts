"use client";
import { firebase } from "./firebase";

/** fetch with the current Firebase ID token attached. */
export async function apiFetch(path: string, init: RequestInit & { json?: unknown; idempotencyKey?: string } = {}) {
  const { json, idempotencyKey, ...rest } = init;
  const headers = new Headers(rest.headers);
  const token = await firebase().auth.currentUser?.getIdToken();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (json !== undefined) headers.set("content-type", "application/json");
  if (idempotencyKey) headers.set("idempotency-key", idempotencyKey);
  const res = await fetch(path, { ...rest, headers, body: json === undefined ? rest.body : JSON.stringify(json) });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? `Request failed (${res.status})`);
  }
  return res;
}

export async function api<T = unknown>(path: string, init?: Parameters<typeof apiFetch>[1]): Promise<T> {
  return (await apiFetch(path, init)).json() as Promise<T>;
}
