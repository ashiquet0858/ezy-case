import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, useSeo, type Product } from "../lib";
import ProductCard from "../components/ProductCard";

type Filters = { brands: string[]; styles: string[]; models: { brand: string; phone_model: string }[] };

export default function Shop() {
  useSeo("Shop Transparent Phone Cases | ClearCase", "Browse clear phone cases by phone model and style.");
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState<Filters>({ brands: [], styles: [], models: [] });
  const [items, setItems] = useState<Product[] | null>(null);
  const brand = params.get("brand") ?? "", model = params.get("model") ?? "", style = params.get("style") ?? "";

  useEffect(() => { api<Filters>("/filters").then(setFilters); }, []);
  useEffect(() => {
    api<Product[]>(`/products?${params.toString()}`).then(setItems);
  }, [params]);

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    if (k === "brand") next.delete("model");
    setParams(next);
  };
  const models = filters.models.filter((m) => !brand || m.brand === brand);

  return (
    <div className="wrap">
      {brand && (
        <p className="crumbs"><Link to="/">Brands</Link> / <Link to={`/brand/${encodeURIComponent(brand)}`}>{brand}</Link>{model && ` / ${model}`}</p>
      )}
      <h1>{model ? `3. Cases for ${model}` : "Transparent phone cases"}</h1>
      <div className="filters">
        <select value={brand} onChange={(e) => set("brand", e.target.value)}>
          <option value="">All brands</option>
          {filters.brands.map((b) => <option key={b}>{b}</option>)}
        </select>
        <select value={model} onChange={(e) => set("model", e.target.value)}>
          <option value="">All models</option>
          {models.map((m) => <option key={m.phone_model}>{m.phone_model}</option>)}
        </select>
        <select value={style} onChange={(e) => set("style", e.target.value)}>
          <option value="">All styles</option>
          {filters.styles.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      {items === null ? <p>Loading…</p> : items.length === 0 ? <p>No cases match those filters.</p> : (
        <div className="grid">{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
      )}
    </div>
  );
}
