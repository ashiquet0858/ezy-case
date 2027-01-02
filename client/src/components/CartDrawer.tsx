import { Link } from "react-router-dom";
import { CaseImage, money, priceOf, useCart } from "../lib";
import { GlassModal } from "./Modal";

/** Glass side panel on desktop, bottom sheet on phones. */
export default function CartDrawer() {
  const { drawer, setDrawer, lines, total, setQty } = useCart();
  if (!drawer) return null;
  const close = () => setDrawer(false);
  return (
    <GlassModal onClose={close} title="Your bag" variant="drawer">
      <h2>Your bag</h2>
      {lines.length === 0 ? (
        <p>Your bag is empty.</p>
      ) : (
        <>
          <div className="drawer-lines">
            {lines.map(({ product: p, qty }) => (
              <div className="drawer-line" key={p.id}>
                <div className="glass-thumb mini"><CaseImage p={p} /></div>
                <div className="grow">
                  <b>{p.style} Case</b>
                  <small>{p.phone_model}</small>
                  <div className="stepper">
                    <button aria-label="Less" onClick={() => setQty(p.id, qty - 1)}>−</button>
                    <span>{qty}</span>
                    <button aria-label="More" disabled={qty >= p.stock} onClick={() => setQty(p.id, qty + 1)}>+</button>
                  </div>
                </div>
                <b>{money(priceOf(p) * qty)}</b>
              </div>
            ))}
          </div>
          <div className="glass-sum"><span>Subtotal</span><b>{money(total)}</b></div>
          <Link to="/cart" className="gbtn solid block" onClick={close}>Checkout</Link>
        </>
      )}
      <button className="gbtn block" onClick={close}>Keep shopping</button>
    </GlassModal>
  );
}
