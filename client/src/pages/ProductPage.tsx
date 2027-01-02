import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, CaseImage, Price, STORE_NAME, useCart, useSeo, type Product } from "../lib";
import { caseKind, wallpaperIndex } from "../case3d/wallpapers";

const Case3DViewer = lazy(() => import("../case3d/Case3DViewer"));

export default function ProductPage() {
  const { slug } = useParams();
  const { add } = useCart();
  const [p, setP] = useState<Product | null>(null);
  const [error, setError] = useState("");
  const [viewerFailed, setViewerFailed] = useState(false);

  useEffect(() => {
    setP(null);
    setError("");
    setViewerFailed(false);
    api<Product>(`/products/${slug}`).then(setP).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Could not load this case.");
    });
  }, [slug]);
  useSeo(p ? (p.seo_title || p.name) : STORE_NAME, p?.seo_description || p?.description);

  if (error) {
    const missing = error === "Not found";
    return (
      <div className="wrap product-message">
        <h1>{missing ? "Case not found" : "We couldn’t load this case"}</h1>
        <p>{missing ? "This case may have been removed or is no longer available." : error}</p>
        <Link className="btn" to="/shop">Browse all cases</Link>
      </div>
    );
  }
  if (!p) {
    return (
      <div className="wrap product product-loading" role="status" aria-label="Loading case" aria-busy="true">
        <div className="skeleton-block skeleton-product-image" />
        <div className="product-skeleton-copy">
          <div className="skeleton-block skeleton-line short" />
          <div className="skeleton-block skeleton-line title-line" />
          <div className="skeleton-block skeleton-line price-line" />
          <div className="skeleton-block skeleton-line" />
          <div className="skeleton-block skeleton-line" />
          <div className="skeleton-block skeleton-button" />
        </div>
      </div>
    );
  }

  // An uploaded 3D model wins; then a product photo; then the built-in 3D case render.
  const show3d = (Boolean(p.model_url) || !p.image_url) && !viewerFailed;

  return (
    <div className="wrap product">
      <div className={`thumb big${show3d ? " has-3d" : ""}`}>
        {show3d ? (
          <Suspense fallback={<CaseImage p={p} />}>
            <Case3DViewer label={p.name} modelUrl={p.model_url || undefined}
              wallpaper={wallpaperIndex(p.id)} kind={caseKind(p.style)} onError={() => setViewerFailed(true)} />
          </Suspense>
        ) : <CaseImage p={p} />}
      </div>
      <div className="product-info">
        <p className="product-eyebrow">{p.brand} · {p.phone_model}</p>
        <h1>{p.name}</h1>
        <p className="price"><Price p={p} /></p>
        <p className="product-description">{p.description}</p>
        <p className={`product-stock${p.stock > 0 && p.stock < 10 ? " warn" : ""}${p.stock < 1 ? " error" : ""}`} role="status">
          {p.stock < 1 ? "Sold out" : p.stock < 10 ? `Only ${p.stock} left` : "In stock"}
        </p>
        <button className="btn product-add" disabled={p.stock < 1} onClick={() => add(p)}>
          Add to cart
        </button>
        <ul className="product-highlights" aria-label="Case features">
          <li>Clear fit made for {p.phone_model}</li>
          {p.style.includes("Anti-Yellow") && <li>Anti-yellowing finish</li>}
          {p.style.includes("MagSafe") && <li>MagSafe compatible</li>}
          {p.style.includes("Shockproof") && <li>Shockproof corners</li>}
        </ul>
        <details className="product-detail">
          <summary>Fit &amp; compatibility</summary>
          <p>Designed for {p.brand} {p.phone_model}. Check your phone model before ordering for the best fit.</p>
          <Link to={`/shop?brand=${encodeURIComponent(p.brand)}&model=${encodeURIComponent(p.phone_model)}`}>See all cases for {p.phone_model} →</Link>
        </details>
        <details className="product-detail">
          <summary>Shipping &amp; returns</summary>
          <p>Free shipping on orders over ₹999. Easy 30-day returns.</p>
        </details>
      </div>
    </div>
  );
}
