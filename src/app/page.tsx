"use client";
import { useState } from "react";
import { ProductCard } from "@/components/ProductCard";
import { ErrorText, input } from "@/components/ui";
import { useProducts } from "@/lib/client/hooks";

export default function Storefront() {
  const { data, error, isLoading } = useProducts();
  const [category, setCategory] = useState("all");
  const [diet, setDiet] = useState("");
  const products = data?.products ?? [];
  const categories = ["all", ...new Set(products.map((p) => p.category))];
  const diets = [...new Set(products.flatMap((p) => p.dietary))];
  const visible = products.filter((p) => (category === "all" || p.category === category) && (!diet || p.dietary.includes(diet)));
  const featured = products.filter((p) => p.featured && p.available);

  return (
    <>
      <section className="rounded-3xl bg-gradient-to-br from-amber-900 to-stone-800 p-10 text-white">
        <h1 className="text-4xl font-bold">Slow coffee, fresh pastry.</h1>
        <p className="mt-2 max-w-xl text-amber-100">Order ahead and follow your drink from the bar to your hand.</p>
        <p className="mt-4 inline-block rounded bg-yellow-300 px-2 py-1 text-xs font-bold text-stone-900">DEMO / SANDBOX: no real charges</p>
      </section>
      {data?.degraded && <p className="rounded-lg bg-yellow-100 p-3 text-sm">Showing our house menu while the live menu service is unavailable.</p>}
      {isLoading && <p>Loading menu…</p>}
      <ErrorText error={error} />
      {featured.length > 0 && (
        <section>
          <h2 className="mb-2 text-xl font-bold">Featured</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{featured.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        </section>
      )}
      <section>
        <h2 className="mb-2 text-xl font-bold">Menu</h2>
        <div className="mb-3 flex flex-wrap gap-2">
          {categories.map((c) => (
            <button key={c} type="button" aria-pressed={c === category} onClick={() => setCategory(c)}
              className={`rounded-full border px-4 py-1 text-sm capitalize ${c === category ? "bg-amber-800 text-white" : "bg-white"}`}>{c}</button>
          ))}
          <select aria-label="Dietary filter" className={input} value={diet} onChange={(e) => setDiet(e.target.value)}>
            <option value="">Any diet</option>
            {diets.map((d) => <option key={d}>{d}</option>)}
          </select>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visible.map((p) => <ProductCard key={p.id} product={p} />)}</div>
      </section>
    </>
  );
}
