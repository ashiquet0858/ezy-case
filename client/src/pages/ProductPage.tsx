import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api, CaseImage, money, useCart, useSeo, type Product } from "../lib";

export default function ProductPage() {
  const { slug } = useParams();
  const { add } = useCart();
  const [p, setP] = useState<Product | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    api<Product>(`/products/${slug}`).then(setP).catch(() => setMissing(true));
  }, [slug]);
  useSeo(p ? (p.seo_title || p.name) : "ClearCase", p?.seo_description || p?.description);

  if (missing) return <p className="wrap">Product not found.</p>;
  if (!p) return <p className="wrap">Loading…</p>;

  return (
    <div className="wrap product">
      <div className="thumb big"><CaseImage p={p} /></div>
      <div>
        <small>{p.brand} · {p.phone_model}</small>
        <h1>{p.name}</h1>
        <p className="price">{money(p.price_cents)}</p>
        <p>{p.description}</p>
        <p className={p.stock < 10 ? "warn" : ""}>
          {p.stock < 1 ? "Sold out" : p.stock < 10 ? `Only ${p.stock} left` : "In stock"}
        </p>
        <button className="btn" disabled={p.stock < 1} onClick={() => add(p)}>
          Add to cart
        </button>
      </div>
    </div>
  );
}
