import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, money, type Product } from "../lib";

export function AdminLogin() {
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const r = await api<{ token: string }>("/admin/login", { method: "POST", body: JSON.stringify({ email, password }) });
      localStorage.setItem("adminToken", r.token);
      nav("/admin");
    } catch (err) { setError((err as Error).message); }
  }
  return (
    <form className="wrap narrow" onSubmit={submit}>
      <h1>Admin login</h1>
      <input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input type="password" required placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p className="error">{error}</p>}
      <button className="btn">Log in</button>
    </form>
  );
}

type OrderItem = { name: string; qty: number; price_cents: number };
type Order = {
  id: number; name: string; email: string; address: string; total_cents: number; status: string;
  payment_method: string; paid: boolean; created_at: string; items: OrderItem[];
};
type Stats = { orders: number; revenue_cents: number; products: number; lowStock: number };

const blank = {
  name: "", description: "", price_cents: 49900, brand: "Apple", phone_model: "", style: "Crystal Clear",
  image_url: "", stock: 20, active: true, seo_title: "", seo_description: "",
};
type Draft = typeof blank & { id?: number };

export function AdminDashboard() {
  const nav = useNavigate();
  const [tab, setTab] = useState<"products" | "orders">("products");
  const [stats, setStats] = useState<Stats | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [s, p, o] = await Promise.all([
        api<Stats>("/admin/stats", { admin: true }),
        api<Product[]>("/admin/products", { admin: true }),
        api<Order[]>("/admin/orders", { admin: true }),
      ]);
      setStats(s); setProducts(p); setOrders(o);
    } catch (e) {
      if ((e as Error).message === "Unauthorized") nav("/admin/login");
      else setError((e as Error).message);
    }
  }, [nav]);
  useEffect(() => { load(); }, [load]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const { id, ...body } = draft;
    try {
      await api(id ? `/admin/products/${id}` : "/admin/products", {
        method: id ? "PUT" : "POST", body: JSON.stringify(body), admin: true,
      });
      setDraft(null); setError(""); load();
    } catch (err) { setError((err as Error).message); }
  }
  async function remove(p: Product) {
    if (!confirm(`Delete "${p.name}"? Hide it instead if it has past orders.`)) return;
    await api(`/admin/products/${p.id}`, { method: "DELETE", admin: true });
    load();
  }
  async function patchOrder(id: number, body: object) {
    await api(`/admin/orders/${id}`, { method: "PATCH", body: JSON.stringify(body), admin: true });
    load();
  }
  const f = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => d && { ...d, [k]: v });

  return (
    <div className="wrap admin">
      <div className="row">
        <h1>Admin</h1>
        <button className="btn small ghost" onClick={() => { localStorage.removeItem("adminToken"); nav("/admin/login"); }}>Log out</button>
      </div>
      {stats && (
        <div className="stats">
          <div><b>{stats.orders}</b>Orders</div>
          <div><b>{money(stats.revenue_cents)}</b>Revenue</div>
          <div><b>{stats.products}</b>Products</div>
          <div><b>{stats.lowStock}</b>Low stock</div>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      <div className="tabs">
        <button className={tab === "products" ? "on" : ""} onClick={() => setTab("products")}>Products</button>
        <button className={tab === "orders" ? "on" : ""} onClick={() => setTab("orders")}>Orders</button>
      </div>

      {tab === "products" && (
        <>
          <button className="btn small" onClick={() => setDraft({ ...blank })}>+ New product</button>
          {draft && (
            <form className="editor" onSubmit={save}>
              <input required placeholder="Name" value={draft.name} onChange={(e) => f("name", e.target.value)} />
              <div className="two">
                <input required placeholder="Brand" value={draft.brand} onChange={(e) => f("brand", e.target.value)} />
                <input required placeholder="Phone model" value={draft.phone_model} onChange={(e) => f("phone_model", e.target.value)} />
              </div>
              <div className="two">
                <input required placeholder="Style (e.g. MagSafe Clear)" value={draft.style} onChange={(e) => f("style", e.target.value)} />
                <input placeholder="Image URL (optional)" value={draft.image_url} onChange={(e) => f("image_url", e.target.value)} />
              </div>
              <div className="two">
                <label>Price (₹ INR)
                  <input type="number" step="0.01" min={0} value={draft.price_cents / 100}
                    onChange={(e) => f("price_cents", Math.round(Number(e.target.value) * 100))} />
                </label>
                <label>Stock
                  <input type="number" min={0} value={draft.stock} onChange={(e) => f("stock", Number(e.target.value))} />
                </label>
              </div>
              <textarea rows={3} placeholder="Description" value={draft.description} onChange={(e) => f("description", e.target.value)} />
              <input placeholder="SEO title" value={draft.seo_title} onChange={(e) => f("seo_title", e.target.value)} />
              <textarea rows={2} maxLength={200} placeholder="SEO description (max 200 chars)" value={draft.seo_description} onChange={(e) => f("seo_description", e.target.value)} />
              <label className="check"><input type="checkbox" checked={draft.active} onChange={(e) => f("active", e.target.checked)} /> Visible in shop</label>
              <div className="row">
                <button className="btn small">Save</button>
                <button type="button" className="btn small ghost" onClick={() => setDraft(null)}>Cancel</button>
              </div>
            </form>
          )}
          <div className="tablewrap"><table>
            <thead><tr><th>Name</th><th>Price</th><th>Stock</th><th>Status</th><th /></tr></thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td><td>{money(p.price_cents)}</td>
                  <td className={p.stock < 10 ? "warn" : ""}>{p.stock}</td>
                  <td>{p.active ? "Live" : "Hidden"}</td>
                  <td className="actions">
                    <button onClick={() => setDraft({ ...p })}>Edit</button>
                    <button onClick={() => remove(p)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}

      {tab === "orders" && (
        <div className="tablewrap"><table>
          <thead><tr><th>#</th><th>Customer</th><th>Items</th><th>Total</th><th>Payment</th><th>Status</th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td>{o.id}</td>
                <td>{o.name}<br /><small>{o.email}</small><br /><small>{o.address}</small></td>
                <td>{o.items.map((i) => <div key={i.name}>{i.qty}× {i.name}</div>)}</td>
                <td>{money(o.total_cents)}</td>
                <td>
                  {o.payment_method === "card" ? "Card" : "Pay on delivery"}<br />
                  <label className="check"><input type="checkbox" checked={o.paid} onChange={(e) => patchOrder(o.id, { paid: e.target.checked })} /> Paid</label>
                </td>
                <td>
                  <select value={o.status} onChange={(e) => patchOrder(o.id, { status: e.target.value })}>
                    {["new", "processing", "shipped", "delivered", "cancelled"].map((s) => <option key={s}>{s}</option>)}
                  </select>
                </td>
              </tr>
            ))}
            {orders.length === 0 && <tr><td colSpan={6}>No orders yet.</td></tr>}
          </tbody>
        </table></div>
      )}
    </div>
  );
}
