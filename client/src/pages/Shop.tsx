import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, STORE_NAME, useSeo, type Product } from "../lib";
import ProductCard from "../components/ProductCard";

type Filters = { brands: string[]; styles: string[]; models: { brand: string; phone_model: string }[] };

function FilterFields({ filters, brand, model, style, onChange }: {
  filters: Filters;
  brand: string;
  model: string;
  style: string;
  onChange: (key: string, value: string) => void;
}) {
  const models = filters.models.filter((item) => !brand || item.brand === brand);
  return (
    <div className="filter-fields">
      <label>
        Brand
        <select value={brand} onChange={(e) => onChange("brand", e.target.value)}>
          <option value="">All brands</option>
          {filters.brands.map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
      <label>
        Phone model
        <select value={model} onChange={(e) => onChange("model", e.target.value)} disabled={!brand && models.length === 0}>
          <option value="">All models</option>
          {models.map((item) => <option key={`${item.brand}-${item.phone_model}`} value={item.phone_model}>{item.phone_model}</option>)}
        </select>
      </label>
      <label>
        Case style
        <select value={style} onChange={(e) => onChange("style", e.target.value)}>
          <option value="">All styles</option>
          {filters.styles.map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
    </div>
  );
}

function ProductSkeleton() {
  return (
    <div className="card skeleton-card" aria-hidden="true">
      <div className="skeleton-block skeleton-thumb" />
      <div className="skeleton-block skeleton-line short" />
      <div className="skeleton-block skeleton-line" />
      <div className="skeleton-block skeleton-line price-line" />
    </div>
  );
}

export default function Shop() {
  useSeo(`Shop Transparent Phone Cases | ${STORE_NAME}`, "Browse clear phone cases by phone model and style.");
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState<Filters>({ brands: [], styles: [], models: [] });
  const [items, setItems] = useState<Product[] | null>(null);
  const [error, setError] = useState("");
  const [filtersError, setFiltersError] = useState("");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const brand = params.get("brand") ?? "", model = params.get("model") ?? "", style = params.get("style") ?? "";

  useEffect(() => {
    api<Filters>("/filters").then(setFilters).catch((err: unknown) => {
      setFiltersError(err instanceof Error ? err.message : "Could not load filters.");
    });
  }, []);

  useEffect(() => {
    setItems(null);
    setError("");
    api<Product[]>(`/products?${params.toString()}`).then(setItems).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Could not load cases.");
    });
  }, [params]);

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    if (k === "brand") next.delete("model");
    setParams(next);
  };
  const clearFilters = () => {
    const next = new URLSearchParams(params);
    next.delete("brand");
    next.delete("model");
    next.delete("style");
    setParams(next);
  };
  const activeFilters = [
    brand && { key: "brand", label: brand },
    model && { key: "model", label: model },
    style && { key: "style", label: style },
  ].filter((filter): filter is { key: string; label: string } => Boolean(filter));

  useEffect(() => {
    if (!mobileFiltersOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileFiltersOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileFiltersOpen]);

  return (
    <div className="wrap shop-page">
      {brand && (
        <p className="crumbs"><Link to="/">Brands</Link> / <Link to={`/brand/${encodeURIComponent(brand)}`}>{brand}</Link>{model && ` / ${model}`}</p>
      )}
      <div className="shop-heading">
        <div>
          <h1>{model ? `Cases for ${model}` : "Transparent phone cases"}</h1>
          {items && <p className="results-count">{items.length} {items.length === 1 ? "case" : "cases"}</p>}
        </div>
        <button className="btn ghost mobile-filter-button" onClick={() => setMobileFiltersOpen(true)}>
          Filters{activeFilters.length > 0 && <span className="filter-count">{activeFilters.length}</span>}
        </button>
      </div>
      {activeFilters.length > 0 && (
        <div className="active-filters" aria-label="Active filters">
          {activeFilters.map((filter) => (
            <button key={filter.key} className="filter-chip" onClick={() => set(filter.key, "")}>
              {filter.label}<span aria-hidden="true"> ×</span><span className="sr-only">Remove {filter.label} filter</span>
            </button>
          ))}
          <button className="clear-filters" onClick={clearFilters}>Clear all</button>
        </div>
      )}
      <div className="shop-layout">
        <aside className="shop-sidebar" aria-label="Filter cases">
          <h2>Filter by</h2>
          {filtersError && <p className="error" role="alert">{filtersError}</p>}
          <FilterFields filters={filters} brand={brand} model={model} style={style} onChange={set} />
        </aside>
        <section className="shop-results" aria-label="Cases">
          {error ? <p className="error" role="alert">{error}</p> : items === null ? (
            <div className="grid" role="status" aria-label="Loading cases" aria-busy="true">
              {Array.from({ length: 8 }, (_, index) => <ProductSkeleton key={index} />)}
            </div>
          ) : items.length === 0 ? (
            <div className="empty-results">
              <h2>No cases match those filters</h2>
              <p>Try another phone model or remove a filter to see more cases.</p>
              {activeFilters.length > 0 && <button className="btn ghost" onClick={clearFilters}>Clear filters</button>}
            </div>
          ) : (
            <div className="grid">{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
          )}
        </section>
      </div>
      {mobileFiltersOpen && (
        <div className="filter-backdrop">
          <button className="filter-dismiss" aria-label="Close filters" onClick={() => setMobileFiltersOpen(false)} />
          <section className="mobile-filter-sheet" role="dialog" aria-modal="true" aria-labelledby="filter-title">
            <div className="filter-sheet-head">
              <h2 id="filter-title">Filter cases</h2>
              <button className="filter-close" aria-label="Close filters" onClick={() => setMobileFiltersOpen(false)}>×</button>
            </div>
            {filtersError && <p className="error" role="alert">{filtersError}</p>}
            <FilterFields filters={filters} brand={brand} model={model} style={style} onChange={set} />
            <button className="btn filter-done" onClick={() => setMobileFiltersOpen(false)}>
              Show {items?.length ?? "all"} cases
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
