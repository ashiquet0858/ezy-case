import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { CaseImage, money, useCart, type Product } from "../lib";

/** Frosted-glass dialog: blurred, dimmed page behind it; closes on Esc, backdrop click or ✕. */
export function GlassModal({ onClose, title, children, variant = "" }: { onClose: () => void; title: string; children: ReactNode; variant?: string }) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, []);

  // Portaled to <body>: cards use backdrop-filter/transform, which would otherwise trap a fixed overlay inside the card.
  return createPortal(
    <div className={`glass-backdrop ${variant}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="glass-panel" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel}>
        <button className="glass-close" onClick={onClose} aria-label="Close">✕</button>
        {children}
      </div>
    </div>,
    document.body
  );
}

/** Appears whenever something is added to the cart. */
export function AddedModal() {
  const { lastAdded, dismissAdded, lines, total, count, setDrawer } = useCart();
  if (!lastAdded) return null;
  return (
    <GlassModal onClose={dismissAdded} title="Added to bag">
      <div className="glass-added">
        <div className="glass-thumb"><CaseImage p={lastAdded} /></div>
        <div>
          <span className="glass-eyebrow">✓ Added to your bag</span>
          <h3>{lastAdded.style} Case</h3>
          <p>{lastAdded.phone_model}</p>
          <strong>{money(lastAdded.price_cents)}</strong>
        </div>
      </div>
      <div className="glass-sum"><span>{count} item{count === 1 ? "" : "s"} in bag ({lines.length} product{lines.length === 1 ? "" : "s"})</span><b>{money(total)}</b></div>
      <div className="glass-actions">
        <button className="gbtn" onClick={dismissAdded}>Keep shopping</button>
        <button className="gbtn solid" onClick={() => { dismissAdded(); setDrawer(true); }}>View bag</button>
      </div>
    </GlassModal>
  );
}

export function QuickView({ p, onClose }: { p: Product; onClose: () => void }) {
  const { add } = useCart();
  return (
    <GlassModal onClose={onClose} title={p.name}>
      <div className="glass-quick">
        <div className="glass-thumb big"><CaseImage p={p} /></div>
        <div>
          <span className="glass-eyebrow">{p.brand} · {p.phone_model}</span>
          <h2>{p.style} Case</h2>
          <p className="glass-price">{money(p.price_cents)}</p>
          <p>{p.description}</p>
          <p className="glass-stock">{p.stock < 1 ? "Sold out" : p.stock < 10 ? `Only ${p.stock} left` : "In stock · ships in 24h"}</p>
          <div className="glass-actions">
            <button className="gbtn solid" disabled={p.stock < 1} onClick={() => { onClose(); add(p); }}>Add to bag</button>
            <Link to={`/product/${p.slug}`} className="gbtn" onClick={onClose}>Full details</Link>
          </div>
        </div>
      </div>
    </GlassModal>
  );
}
