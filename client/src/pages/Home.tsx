import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, PhoneArt, STORE_NAME, useSeo, type Product } from "../lib";
import ProductCard from "../components/ProductCard";

type BrandRow = { brand: string; models: number; logo_url: string };
type Model = { phone_model: string };

const STYLE_TILES = [
  { style: "Crystal Clear", note: "Ultra-slim, glass-like", seed: 1 },
  { style: "Anti-Yellow Shield", note: "Stays clear for good", seed: 2 },
  { style: "MagSafe Clear", note: "Magnet-ready", seed: 3 },
  { style: "Shockproof Armor", note: "3 m drop tested", seed: 4 },
];

function DevicePicker({ brands }: { brands: BrandRow[] }) {
  const nav = useNavigate();
  const [brand, setBrand] = useState("");
  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState("");
  useEffect(() => {
    setModel(""); setModels([]);
    if (brand) api<Model[]>(`/brands/${encodeURIComponent(brand)}/models`).then(setModels);
  }, [brand]);
  return (
    <form className="picker" onSubmit={(e) => { e.preventDefault(); nav(`/shop?brand=${encodeURIComponent(brand)}&model=${encodeURIComponent(model)}`); }}>
      <label>1. Brand
        <select value={brand} onChange={(e) => setBrand(e.target.value)} required>
          <option value="">Select brand</option>
          {brands.map((b) => <option key={b.brand}>{b.brand}</option>)}
        </select>
      </label>
      <label>2. Model
        <select value={model} onChange={(e) => setModel(e.target.value)} disabled={!brand} required>
          <option value="">{brand ? "Select model" : "Pick a brand first"}</option>
          {models.map((m) => <option key={m.phone_model}>{m.phone_model}</option>)}
        </select>
      </label>
      <button className="btn dark" disabled={!model}>Find my case →</button>
    </form>
  );
}

export default function Home() {
  useSeo(`${STORE_NAME} – Transparent Phone Cases for iPhone, Samsung, Xiaomi & more`,
    "Pick your phone brand and model to find a perfectly fitting transparent case. Crystal clear, anti-yellowing and shockproof.");
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [items, setItems] = useState<Product[]>([]);
  useEffect(() => {
    api("/brands").then(setBrands);
    api<Product[]>("/products").then((p) => setItems(p.slice(0, 8)));
  }, []);

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="pill">New · iPhone 18 series cases</span>
          <h1>Clear cases.<br />Nothing to hide.</h1>
          <p>Show off the phone you paid for. Anti-yellowing, drop-proof and cut to fit your exact model.</p>
          <DevicePicker brands={brands} />
        </div>
        <div className="hero-art" aria-hidden>
          <div className="blob" />
          <div className="ph a"><PhoneArt seed={1} /></div>
          <div className="ph b"><PhoneArt seed={5} style="MagSafe" /></div>
          <div className="ph c"><PhoneArt seed={2} style="Shockproof" /></div>
        </div>
      </section>

      <section className="wrap">
        <div className="sec-head"><h2>Shop by brand</h2></div>
        <div className="brand-row">
          {brands.map((b) => (
            <Link key={b.brand} to={`/brand/${encodeURIComponent(b.brand)}`} className="brand-chip">
              <span className="initial">{b.logo_url ? <img src={b.logo_url} alt="" /> : b.brand[0]}</span>
              <strong>{b.brand}</strong>
              <small>{b.models} models</small>
            </Link>
          ))}
        </div>
      </section>

      <section className="wrap">
        <div className="sec-head"><h2>Shop by style</h2><Link to="/shop">View all →</Link></div>
        <div className="style-grid">
          {STYLE_TILES.map((s) => (
            <Link key={s.style} to={`/shop?style=${encodeURIComponent(s.style)}`} className={`style-tile t${s.seed}`}>
              <div className="art"><PhoneArt seed={s.seed + 6} style={s.style} /></div>
              <strong>{s.style}</strong><span>{s.note}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="wrap">
        <div className="sec-head"><h2>Trending cases</h2><Link to="/shop">View all →</Link></div>
        <div className="grid">{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
      </section>

      <section className="trust">
        <div><b>Free shipping</b><span>On orders over ₹999</span></div>
        <div><b>Anti-yellowing</b><span>UV-resistant coating</span></div>
        <div><b>Drop protection</b><span>Air-cushion corners</span></div>
        <div><b>Easy returns</b><span>30-day, no questions</span></div>
      </section>
    </>
  );
}
