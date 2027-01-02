import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { WALLPAPERS, caseKind, wallpaperIndex } from "./case3d/wallpapers";

/** The store's name, used in page titles, the logo and the footer. */
export const STORE_NAME = "ezy liquid object";

export type Product = {
  id: number; slug: string; name: string; description: string; price_cents: number;
  brand: string; phone_model: string; style: string; image_url: string; stock: number;
  active: boolean; seo_title: string; seo_description: string;
  discount_percent?: number; sale_cents?: number;
  /** Only on the single-product endpoint: the phone's uploaded 3D model and photo. */
  model_url?: string; model_image_url?: string;
};

const inr0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
/** Amounts are stored in paise (1/100 rupee); whole rupees show without decimals. */
export const money = (paise: number) => (paise % 100 === 0 ? inr0 : inr2).format(paise / 100);

/** What the customer pays. Carts saved before discounts existed have no sale_cents. */
export const priceOf = (p: Product) => p.sale_cents ?? p.price_cents;

/** Sale price, with the original struck through and the % off when discounted. */
export function Price({ p, qty = 1 }: { p: Product; qty?: number }) {
  const sale = priceOf(p) * qty;
  if (!p.discount_percent) return <>{money(sale)}</>;
  return (
    <span className="price-sale">
      {money(sale)} <s aria-label={`was ${money(p.price_cents * qty)}`}>{money(p.price_cents * qty)}</s>{" "}
      <em>{p.discount_percent}% off</em>
    </span>
  );
}

/** Admin upload of an image or .glb model; returns the file's URL. */
export async function uploadFile(file: File, kind: "image" | "model"): Promise<string> {
  const res = await fetch(`/api/admin/uploads?kind=${kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", Authorization: `Bearer ${localStorage.getItem("adminToken") ?? ""}` },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Upload failed (${res.status})`);
  return data.url;
}

export async function api<T = any>(path: string, opts: RequestInit & { admin?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.admin) headers.Authorization = `Bearer ${localStorage.getItem("adminToken") ?? ""}`;
  const res = await fetch(`/api${path}`, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

/** Sets <title> and meta description for SEO. */
export function useSeo(title: string, description?: string) {
  useEffect(() => {
    document.title = title;
    if (description) {
      let m = document.querySelector('meta[name="description"]');
      if (!m) { m = document.createElement("meta"); m.setAttribute("name", "description"); document.head.appendChild(m); }
      m.setAttribute("content", description);
    }
  }, [title, description]);
}

// ---------- Cart ----------
type CartLine = { product: Product; qty: number };
type CartCtx = {
  lines: CartLine[]; count: number; total: number;
  lastAdded: Product | null; dismissAdded: () => void;
  drawer: boolean; setDrawer: (v: boolean) => void;
  add: (p: Product) => void; setQty: (id: number, qty: number) => void; clear: () => void;
};
const Ctx = createContext<CartCtx>(null!);
export const useCart = () => useContext(Ctx);

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(() => {
    try { return JSON.parse(localStorage.getItem("cart") ?? "[]"); } catch { return []; }
  });
  useEffect(() => { localStorage.setItem("cart", JSON.stringify(lines)); }, [lines]);

  const [lastAdded, setLastAdded] = useState<Product | null>(null);
  const [drawer, setDrawer] = useState(false);
  const add = (product: Product) => {
    setLastAdded(product);
    setLines((ls) => {
      const found = ls.find((l) => l.product.id === product.id);
      if (found) return ls.map((l) => l === found ? { ...l, qty: Math.min(l.qty + 1, product.stock) } : l);
      return [...ls, { product, qty: 1 }];
    });
  };
  const setQty = (id: number, qty: number) =>
    setLines((ls) => ls.flatMap((l) => l.product.id !== id ? [l] : qty <= 0 ? [] : [{ ...l, qty }]));

  return (
    <Ctx.Provider value={{
      lines, add, setQty, drawer, setDrawer, lastAdded, dismissAdded: () => setLastAdded(null), clear: () => setLines([]),
      count: lines.reduce((s, l) => s + l.qty, 0),
      total: lines.reduce((s, l) => s + l.qty * priceOf(l.product), 0),
    }}>{children}</Ctx.Provider>
  );
}

/** A phone seen through a clear case. Used as the product picture when no photo is uploaded. */
export function PhoneArt({ seed, style = "", label = "Transparent phone case" }: { seed: number; style?: string; label?: string }) {
  const [c1, c2] = WALLPAPERS[wallpaperIndex(seed)];
  const id = `p${seed}`;
  const rugged = style.includes("Shockproof");
  return (
    <svg viewBox="0 0 200 260" role="img" aria-label={label}>
      <defs>
        <linearGradient id={`w${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c1} /><stop offset="1" stopColor={c2} /></linearGradient>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".75" /><stop offset=".45" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" stopOpacity=".25" /></linearGradient>
        <filter id={`sh${id}`} x="-30%" y="-10%" width="160%" height="130%"><feDropShadow dx="0" dy="10" stdDeviation="9" floodOpacity=".22" /></filter>
      </defs>
      <g filter={`url(#sh${id})`}>
        <rect x="42" y="12" width="116" height="236" rx="26" fill="#161616" />
        <rect x="44.5" y="14.5" width="111" height="231" rx="23.5" fill={`url(#w${id})`} />
        <rect x="52" y="22" width="40" height="40" rx="12" fill="#101010" opacity=".92" />
        <circle cx="64" cy="34" r="7" fill="#2b2b2b" stroke="#555" /><circle cx="80" cy="34" r="7" fill="#2b2b2b" stroke="#555" />
        <circle cx="72" cy="51" r="7" fill="#2b2b2b" stroke="#555" />
        {style.includes("MagSafe") && <circle cx="100" cy="140" r="30" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2" strokeDasharray="3 5" />}
        {/* the clear case itself */}
        <rect x="38" y="8" width="124" height="244" rx="30" fill={`url(#s${id})`} stroke="#fff" strokeOpacity=".9" strokeWidth={rugged ? 3 : 1.5} />
        <rect x="38" y="8" width="124" height="244" rx="30" fill="none" stroke="#9ad7ff" strokeOpacity=".5" strokeWidth=".8" />
        {rugged && [[38, 8], [162, 8], [38, 252], [162, 252]].map(([x, y], i) => <circle key={i} cx={x + (x < 100 ? 10 : -10)} cy={y + (y < 100 ? 10 : -10)} r="9" fill="#fff" fillOpacity=".35" />)}
        {style.includes("Anti-Yellow") && <path d="M138 196 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#fff" />}
      </g>
    </svg>
  );
}

/** 3D-rendered still of the case; null until it is ready (or if WebGL is unavailable). three.js loads lazily. */
function useCaseStill(p: Product) {
  const [src, setSrc] = useState<string | null>(null);
  const skip = Boolean(p.image_url);
  useEffect(() => {
    if (skip) return;
    let live = true;
    import("./case3d/still")
      .then((m) => m.getCaseStill(wallpaperIndex(p.id), caseKind(p.style)))
      .then((url) => { if (live) setSrc(url); })
      .catch(() => {});
    return () => { live = false; };
  }, [skip, p.id, p.style]);
  return src;
}

export function CaseImage({ p }: { p: Product }) {
  const still = useCaseStill(p);
  if (p.image_url) return <img src={p.image_url} alt={p.name} loading="lazy" />;
  if (still) return <img src={still} alt={p.name} decoding="async" />;
  return <PhoneArt seed={p.id} style={p.style} label={p.name} />;
}
