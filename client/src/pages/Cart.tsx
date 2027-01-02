import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, money, priceOf, STORE_NAME, useCart, useSeo } from "../lib";

export function Cart() {
  useSeo(`Your Cart | ${STORE_NAME}`);
  const { lines, total, setQty, clear } = useCart();
  const [form, setForm] = useState({ name: "", email: "", address: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      const r = await api<{ orderId: number; mode: string; url?: string }>("/checkout", {
        method: "POST",
        body: JSON.stringify({ ...form, items: lines.map((l) => ({ productId: l.product.id, qty: l.qty })) }),
      });
      if (r.url) { window.location.href = r.url; return; }
      clear();
      window.location.href = `/order/success?order=${r.orderId}`;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (lines.length === 0)
    return <div className="wrap"><h1>Your cart is empty</h1><Link to="/shop" className="btn">Browse cases</Link></div>;

  return (
    <div className="wrap cart">
      <section>
        <h1>Your cart</h1>
        {lines.map(({ product: p, qty }) => (
          <div className="cart-line" key={p.id}>
            <span>{p.name}</span>
            <input type="number" min={0} max={p.stock} value={qty}
              onChange={(e) => setQty(p.id, Math.min(Number(e.target.value), p.stock))} />
            <b>{money(priceOf(p) * qty)}</b>
          </div>
        ))}
        <p className="total">Total: {money(total)}</p>
      </section>
      <form onSubmit={submit}>
        <h2>Delivery details</h2>
        <input required placeholder="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input required type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <textarea required placeholder="Delivery address" rows={3} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        {error && <p className="error">{error}</p>}
        <button className="btn" disabled={busy}>{busy ? "Processing…" : "Place order"}</button>
      </form>
    </div>
  );
}

export function Success() {
  useSeo(`Order confirmed | ${STORE_NAME}`);
  const { clear } = useCart();
  const [params] = useSearchParams();
  const sessionId = params.get("session_id");
  const [state, setState] = useState<"checking" | "paid" | "unpaid">(sessionId ? "checking" : "paid");

  useEffect(() => {
    if (!sessionId) return;
    api<{ paid: boolean }>(`/checkout/confirm?session_id=${sessionId}`)
      .then((r) => { setState(r.paid ? "paid" : "unpaid"); if (r.paid) clear(); })
      .catch(() => setState("unpaid"));
  }, [sessionId]);

  return (
    <div className="wrap">
      {state === "checking" && <h1>Confirming payment…</h1>}
      {state === "paid" && <><h1>Thank you!</h1><p>Order #{params.get("order")} is confirmed. We'll email you when it ships.</p></>}
      {state === "unpaid" && <><h1>Payment not completed</h1><p>Your card was not charged. <Link to="/cart">Back to cart</Link></p></>}
    </div>
  );
}
