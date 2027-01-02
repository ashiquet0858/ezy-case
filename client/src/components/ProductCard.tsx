import { useState } from "react";
import { Link } from "react-router-dom";
import { QuickView } from "./Modal";
import { CaseImage, Price, useCart, type Product } from "../lib";

const badge = (s: string) =>
  s.includes("Anti-Yellow") ? "Anti-Yellow" : s.includes("MagSafe") ? "MagSafe" : s.includes("Shockproof") ? "Shockproof" : "";

export default function ProductCard({ p }: { p: Product }) {
  const { add } = useCart();
  const b = badge(p.style);
  const [quick, setQuick] = useState(false);
  return (
    <article className="card">
      <Link to={`/product/${p.slug}`} className="thumb">
        {b && <span className="tag">{b}</span>}
        {!!p.discount_percent && <span className="tag sale">{p.discount_percent}% off</span>}
        {p.stock > 0 && p.stock < 10 && <span className="tag low">Only {p.stock} left</span>}
        <CaseImage p={p} />
        <button type="button" className="qv" onClick={(e) => { e.preventDefault(); setQuick(true); }}>Quick view</button>
      </Link>
      <div className="card-body">
        <small>{p.phone_model}</small>
        <h3><Link to={`/product/${p.slug}`}>{p.style} Case</Link></h3>
        <div className="row">
          <strong><Price p={p} /></strong>
          <button className="add" disabled={p.stock < 1} onClick={() => add(p)} aria-label={`Add ${p.name} to cart`}>
            {p.stock < 1 ? "Sold out" : "+ Add"}
          </button>
        </div>
      </div>
      {quick && <QuickView p={p} onClose={() => setQuick(false)} />}
    </article>
  );
}
