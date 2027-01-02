import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, money, STORE_NAME, useSeo } from "../lib";

export default function Brand() {
  const { brand = "" } = useParams();
  useSeo(`${brand} Transparent Cases | ${STORE_NAME}`, `Choose your ${brand} model to see clear cases that fit it perfectly.`);
  const [models, setModels] = useState<{ phone_model: string; styles: number; from_cents: number; image_url: string }[] | null>(null);
  useEffect(() => {
    setModels(null);
    api(`/brands/${encodeURIComponent(brand)}/models`).then(setModels);
  }, [brand]);

  return (
    <div className="wrap">
      <p className="crumbs"><Link to="/">Brands</Link> / {brand}</p>
      <h1>2. Choose your {brand} model</h1>
      {models === null ? <p>Loading…</p> : models.length === 0 ? <p>No models yet.</p> : (
        <div className="brand-grid">
          {models.map((m) => (
            <Link key={m.phone_model} to={`/shop?brand=${encodeURIComponent(brand)}&model=${encodeURIComponent(m.phone_model)}`} className="brand-tile">
              {m.image_url && <img className="model-photo" src={m.image_url} alt="" loading="lazy" />}
              <strong>{m.phone_model}</strong>
              <span>{m.styles} styles · from {money(m.from_cents)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
