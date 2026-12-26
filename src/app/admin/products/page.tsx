"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button, card, ErrorText, input, Table } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useProducts } from "@/lib/client/hooks";
import { formatMoney } from "@/lib/shared/pricing";
import type { ExternalConfig, ProductApiConfig } from "@/lib/shared/schemas";
import type { Product } from "@/lib/shared/types";

const EMPTY: ExternalConfig = {
  baseUrl: "https://", listPath: "", method: "GET", authHeaderName: "", authEnvRef: "", itemsPath: "", priceUnit: "major",
  fieldMap: { id: "id", name: "title", price: "price", category: "category", description: "description", imageUrl: "image", available: "", featured: "", dietary: "" },
};
interface TestResult { ok: boolean; total: number; rejected: number; errors: string[]; preview: Product[] }
const BLANK = { id: "", name: "", category: "coffee", price: "", cost: "", description: "" };

export default function ProductApiManager() {
  const client = useQueryClient();
  const saved = useQuery({ queryKey: ["product-api"], queryFn: () => api<{ config: ProductApiConfig; availableEnvRefs: string[] }>("/api/admin/product-api"), refetchOnWindowFocus: false });
  const active = useProducts();
  const internal = useQuery({ queryKey: ["admin-products"], queryFn: () => api<{ products: Product[] }>("/api/admin/products") });
  const [source, setSource] = useState<ProductApiConfig["source"]>("internal");
  const [fallback, setFallback] = useState(true);
  const [ext, setExt] = useState<ExternalConfig>(EMPTY);
  const [draft, setDraft] = useState(BLANK);

  useEffect(() => {
    const c = saved.data?.config;
    if (!c) return;
    setSource(c.source); setFallback(c.fallbackToInternal); if (c.external) setExt(c.external);
  }, [saved.data]);

  const refresh = () => Promise.all(["products", "admin-products", "product-api"].map((k) => client.invalidateQueries({ queryKey: [k] })));
  const test = useMutation({ mutationFn: () => api<TestResult>("/api/admin/product-api/test", { method: "POST", json: ext }) });
  const save = useMutation({
    mutationFn: () => api("/api/admin/product-api", { method: "PUT", json: { source, fallbackToInternal: fallback, external: source === "external" ? ext : saved.data?.config.external ?? null } }),
    onSuccess: refresh,
  });
  const toggle = useMutation({
    mutationFn: (p: Product) => api(`/api/admin/products/${p.id}/availability`, { method: "PATCH", json: { available: !p.available } }),
    onSuccess: refresh,
  });
  const upsert = useMutation({
    mutationFn: () => {
      // Keep modifiers, dietary tags etc. that this short form does not edit.
      const existing = internal.data?.products.find((p) => p.id === draft.id);
      return api("/api/admin/products", { method: "POST", json: {
        ...existing, id: draft.id, name: draft.name, category: draft.category, description: draft.description,
        priceCents: Math.round(Number(draft.price) * 100),
        ...(draft.cost === "" ? {} : { costCents: Math.round(Number(draft.cost) * 100) }),
      } });
    },
    onSuccess: () => { setDraft(BLANK); return refresh(); },
  });

  const field = (label: string, value: string, set: (v: string) => void) => (
    <label key={label} className="block text-sm">{label}<input className={`${input} w-full`} value={value} onChange={(e) => set(e.target.value)} /></label>
  );

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Product API manager</h1>
      <div className={`${card} space-y-3`}>
        <label className="block text-sm">Active source
          <select className={`${input} ml-2`} value={source} onChange={(e) => setSource(e.target.value as ProductApiConfig["source"])}>
            <option value="internal">Internal Firestore info-base</option><option value="external">External REST endpoint</option><option value="mock">Demo JSON preset</option>
          </select>
        </label>
        {source === "external" && (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              {field("Base URL (https)", ext.baseUrl, (v) => setExt({ ...ext, baseUrl: v }))}
              {field("List path", ext.listPath, (v) => setExt({ ...ext, listPath: v }))}
              <label className="block text-sm">Method
                <select className={`${input} w-full`} value={ext.method} onChange={(e) => setExt({ ...ext, method: e.target.value as "GET" | "POST" })}><option>GET</option><option>POST</option></select>
              </label>
              <label className="block text-sm">Price unit in payload
                <select className={`${input} w-full`} value={ext.priceUnit} onChange={(e) => setExt({ ...ext, priceUnit: e.target.value as "major" | "minor" })}><option value="major">Dollars (4.50)</option><option value="minor">Cents (450)</option></select>
              </label>
              {field("Auth header name (optional)", ext.authHeaderName, (v) => setExt({ ...ext, authHeaderName: v }))}
              <label className="block text-sm">Secret env var
                <select className={`${input} w-full`} value={ext.authEnvRef} onChange={(e) => setExt({ ...ext, authEnvRef: e.target.value })}>
                  <option value="">none</option>{saved.data?.availableEnvRefs.map((r) => <option key={r}>{r}</option>)}
                </select>
              </label>
              {field("Items path (e.g. data.items)", ext.itemsPath, (v) => setExt({ ...ext, itemsPath: v }))}
            </div>
            <h3 className="text-sm font-bold">Field mapping (dot paths inside each item)</h3>
            <div className="grid gap-2 sm:grid-cols-3">
              {Object.entries(ext.fieldMap).map(([k, v]) => field(k, v, (next) => setExt({ ...ext, fieldMap: { ...ext.fieldMap, [k]: next } })))}
            </div>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={fallback} onChange={(e) => setFallback(e.target.checked)} />Fall back to the internal menu if this source fails</label>
            <Button variant="ghost" disabled={test.isPending} onClick={() => test.mutate()}>Test connection & preview mapping</Button>
            <ErrorText error={test.error} />
            {test.data && (
              <div className="text-sm">
                <p className={test.data.ok ? "text-emerald-700" : "text-red-700"}>{test.data.ok ? "OK" : "Failed"}: {test.data.total} valid, {test.data.rejected} rejected</p>
                <ul>{test.data.errors.map((e) => <li key={e}>{e}</li>)}</ul>
                <pre className="max-h-60 overflow-auto rounded bg-stone-100 p-2 text-xs">{JSON.stringify(test.data.preview, null, 2)}</pre>
              </div>
            )}
          </>
        )}
        <ErrorText error={save.error ?? saved.error} />
        <Button disabled={save.isPending || !saved.data} onClick={() => save.mutate()}>Save source</Button>
        {save.isSuccess && <span className="ml-2 text-sm text-emerald-700">Saved</span>}
      </div>

      <h2 className="font-bold">Live catalog {active.data?.degraded && "(fallback in use)"}</h2>
      <ErrorText error={toggle.error} />
      <Table head={["Name", "Category", "Price", "Availability"]}>
        {active.data?.products.map((p) => (
          <tr key={p.id}><td>{p.name}</td><td>{p.category}</td><td>{formatMoney(p.priceCents)}</td>
            <td><Button variant="ghost" onClick={() => toggle.mutate(p)}>{p.available ? "Available" : "Sold out"}</Button></td></tr>
        ))}
      </Table>

      <div className={`${card} space-y-2`}>
        <h2 className="font-bold">Add or edit an internal product</h2>
        <select aria-label="Load product" className={input} value="" onChange={(e) => {
          const p = internal.data?.products.find((x) => x.id === e.target.value);
          if (p) setDraft({ id: p.id, name: p.name, category: p.category, price: String(p.priceCents / 100), cost: "", description: p.description });
        }}>
          <option value="">Load existing…</option>{internal.data?.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(BLANK) as (keyof typeof BLANK)[]).map((k) => field(k === "cost" ? "unit cost (blank = keep)" : k, draft[k], (v) => setDraft({ ...draft, [k]: v })))}
        </div>
        <ErrorText error={upsert.error} />
        <Button disabled={!draft.id || !draft.name || !draft.price || upsert.isPending} onClick={() => upsert.mutate()}>Save product</Button>
      </div>
    </div>
  );
}
