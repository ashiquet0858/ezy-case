import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { api, money, uploadFile, type Product } from "../lib";
import { GlassModal } from "../components/Modal";

const Case3DViewer = lazy(() => import("../case3d/Case3DViewer"));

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

// ---------- Types ----------
type OrderItem = { name: string; qty: number; price_cents: number };
type Order = {
  id: number; name: string; email: string; address: string; total_cents: number; status: string;
  payment_method: string; paid: boolean; created_at: string; items: OrderItem[];
};
type Stats = { orders: number; revenue_cents: number; products: number; lowStock: number };
type Phone = { id: number; brand_id: number; name: string; image_url: string; model_url: string; products: number };
type Brand = { id: number; name: string; logo_url: string; products: number; models: Phone[] };
type CaseType = { id: number; name: string; description: string; price_cents: number; products: number };

const rupees = (paise: number) => String(paise / 100);
const toPaise = (s: string) => Math.round(Number(s) * 100);
const salePrice = (paise: number, pct: number) => Math.floor((paise * (100 - pct)) / 100);
const errText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

// ---------- Upload field (image or .glb) ----------
const ACCEPT = { image: "image/png,image/jpeg,image/webp,image/avif", model: ".glb,model/gltf-binary" };
const MAX_MB = { image: 5, model: 20 };

function UploadField({ label, kind, value, onChange, required = false }: {
  label: string; kind: "image" | "model"; value: string; onChange: (url: string) => void; required?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewFailed, setPreviewFailed] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError("");
    if (file.size > MAX_MB[kind] * 1024 * 1024) return setError(`File too large (max ${MAX_MB[kind]} MB)`);
    setBusy(true);
    try { setPreviewFailed(false); onChange(await uploadFile(file, kind)); }
    catch (e) { setError(errText(e)); }
    finally { setBusy(false); }
  }

  return (
    <div className="upload">
      <span className="upload-label">{label}{required ? " *" : " (optional)"}</span>
      <div className={`upload-box${kind === "model" && value ? " has-3d" : ""}`}>
        {!value ? <span className="upload-empty">{kind === "image" ? "No image yet" : "No 3D model yet"}</span>
          : kind === "image" ? <img src={value} alt="" />
          : previewFailed ? <span className="upload-empty">3D model uploaded (preview unavailable)</span>
          : <Suspense fallback={<span className="upload-empty">Loading preview…</span>}>
              <Case3DViewer label="Uploaded 3D model" modelUrl={value} onError={() => setPreviewFailed(true)} />
            </Suspense>}
      </div>
      <div className="upload-actions">
        <button type="button" className="gbtn" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Uploading…" : value ? "Replace" : kind === "image" ? "Choose image" : "Choose .glb file"}
        </button>
        {value && !required && <button type="button" className="gbtn" onClick={() => onChange("")}>Remove</button>}
      </div>
      <small className="upload-hint">{kind === "image" ? "PNG, JPEG, WebP or AVIF, up to 5 MB" : "Binary glTF (.glb), up to 20 MB"}</small>
      <input ref={input} type="file" accept={ACCEPT[kind]} className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

/** Modal with a form, its own error line and a busy-aware submit button. */
function FormModal({ title, onClose, onSubmit, submitLabel, children }: {
  title: string; onClose: () => void; onSubmit: () => Promise<void>; submitLabel: string; children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try { await onSubmit(); onClose(); }
    catch (err) { setError(errText(err)); setBusy(false); }
  }
  return (
    <GlassModal onClose={onClose} title={title}>
      <form className="admin-form" onSubmit={submit}>
        <h2>{title}</h2>
        {children}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="glass-actions">
          <button type="button" className="gbtn" onClick={onClose}>Cancel</button>
          <button className="gbtn solid" disabled={busy}>{busy ? "Saving…" : submitLabel}</button>
        </div>
      </form>
    </GlassModal>
  );
}

// ---------- Brand / phone / case type modals ----------
function BrandModal({ brand, onClose, onSaved }: { brand?: Brand; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(brand?.name ?? "");
  const [logo, setLogo] = useState(brand?.logo_url ?? "");
  return (
    <FormModal title={brand ? `Edit ${brand.name}` : "Add brand"} submitLabel={brand ? "Save brand" : "Add brand"} onClose={onClose}
      onSubmit={async () => {
        await api(brand ? `/admin/brands/${brand.id}` : "/admin/brands", {
          method: brand ? "PUT" : "POST", admin: true, body: JSON.stringify({ name, logo_url: logo }),
        });
        onSaved();
      }}>
      <label>Brand name *<input required maxLength={60} placeholder="e.g. Apple, Samsung" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
      <UploadField label="Brand logo" kind="image" value={logo} onChange={setLogo} />
    </FormModal>
  );
}

function PhoneModal({ brand, phone, caseTypes, onClose, onSaved }: {
  brand: Brand; phone?: Phone; caseTypes: CaseType[]; onClose: () => void; onSaved: () => void;
}) {
  const [name, setName] = useState(phone?.name ?? "");
  const [image, setImage] = useState(phone?.image_url ?? "");
  const [model, setModel] = useState(phone?.model_url ?? "");
  const [typeIds, setTypeIds] = useState<number[]>(() => caseTypes.map((t) => t.id));
  const [stock, setStock] = useState("20");
  const toggle = (id: number) => setTypeIds((ids) => ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]);

  return (
    <FormModal title={phone ? `Edit ${phone.name}` : `Add ${brand.name} phone`} submitLabel={phone ? "Save phone" : "Add phone"} onClose={onClose}
      onSubmit={async () => {
        if (!image) throw new Error("Please upload a phone image");
        const body = phone ? { name, image_url: image, model_url: model }
          : { name, image_url: image, model_url: model, case_type_ids: typeIds, stock: Number(stock) };
        await api(phone ? `/admin/models/${phone.id}` : `/admin/brands/${brand.id}/models`, {
          method: phone ? "PUT" : "POST", admin: true, body: JSON.stringify(body),
        });
        onSaved();
      }}>
      <label>Phone model *<input required maxLength={80} placeholder="e.g. iPhone 17 Pro" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
      <div className="two">
        <UploadField label="Phone image" kind="image" value={image} onChange={setImage} required />
        <UploadField label="3D model" kind="model" value={model} onChange={setModel} />
      </div>
      {!phone && caseTypes.length > 0 && (
        <fieldset className="case-pick">
          <legend>Sell these case types (you can change price, discount and stock later)</legend>
          {caseTypes.map((t) => (
            <label key={t.id} className="check">
              <input type="checkbox" checked={typeIds.includes(t.id)} onChange={() => toggle(t.id)} />
              {t.name} <small>· {money(t.price_cents)}</small>
            </label>
          ))}
          <label>Starting stock for each case
            <input type="number" min={0} max={100000} value={stock} onChange={(e) => setStock(e.target.value)} />
          </label>
        </fieldset>
      )}
    </FormModal>
  );
}

function CaseTypeModal({ type, onClose, onSaved }: { type?: CaseType; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(type?.name ?? "");
  const [description, setDescription] = useState(type?.description ?? "");
  const [price, setPrice] = useState(type ? rupees(type.price_cents) : "499");
  return (
    <FormModal title={type ? `Edit ${type.name}` : "Add case type"} submitLabel={type ? "Save case type" : "Add case type"} onClose={onClose}
      onSubmit={async () => {
        await api(type ? `/admin/case-types/${type.id}` : "/admin/case-types", {
          method: type ? "PUT" : "POST", admin: true, body: JSON.stringify({ name, description, price_cents: toPaise(price) }),
        });
        onSaved();
      }}>
      <label>Name *<input required maxLength={60} placeholder="e.g. Shockproof Armor" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
      <label>Description<textarea rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <label>Default price (₹) *
        <input required type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
        <small>Used for new phones. Existing cases keep their own price.</small>
      </label>
    </FormModal>
  );
}

/** One case of a phone: price, discount, stock and visibility, saved with PATCH. */
function CaseRow({ p, onSaved }: { p: Product; onSaved: () => void }) {
  const [price, setPrice] = useState(rupees(p.price_cents));
  const [discount, setDiscount] = useState(String(p.discount_percent ?? 0));
  const [stock, setStock] = useState(String(p.stock));
  const [active, setActive] = useState(p.active);
  const [state, setState] = useState<"" | "saving" | "saved">("");
  const [error, setError] = useState("");
  const dirty = toPaise(price) !== p.price_cents || Number(discount) !== (p.discount_percent ?? 0)
    || Number(stock) !== p.stock || active !== p.active;

  async function save() {
    setState("saving"); setError("");
    try {
      await api(`/admin/products/${p.id}`, {
        method: "PATCH", admin: true,
        body: JSON.stringify({ price_cents: toPaise(price), discount_percent: Number(discount), stock: Number(stock), active }),
      });
      setState("saved"); onSaved();
    } catch (e) { setError(errText(e)); setState(""); }
  }
  const pct = Math.min(90, Math.max(0, Number(discount) || 0));
  return (
    <tr>
      <td><b>{p.style}</b>{error && <div className="form-error">{error}</div>}</td>
      <td><input aria-label={`${p.style} price in rupees`} type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></td>
      <td><input aria-label={`${p.style} discount percent`} type="number" min={0} max={90} value={discount} onChange={(e) => setDiscount(e.target.value)} /></td>
      <td>{money(salePrice(toPaise(price), pct))}</td>
      <td><input aria-label={`${p.style} stock`} type="number" min={0} value={stock} onChange={(e) => setStock(e.target.value)} className={Number(stock) < 10 ? "low" : ""} /></td>
      <td><input aria-label={`${p.style} visible in shop`} type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /></td>
      <td>
        <button type="button" className="gbtn small" disabled={!dirty || state === "saving"} onClick={save}>
          {state === "saving" ? "Saving…" : !dirty && state === "saved" ? "Saved ✓" : "Save"}
        </button>
      </td>
    </tr>
  );
}

function CasesModal({ brand, phone, products, caseTypes, onClose, onSaved }: {
  brand: Brand; phone: Phone; products: Product[]; caseTypes: CaseType[]; onClose: () => void; onSaved: () => void;
}) {
  const cases = products.filter((p) => p.brand === brand.name && p.phone_model === phone.name);
  const missing = caseTypes.filter((t) => !cases.some((c) => c.style === t.name));
  const [typeId, setTypeId] = useState("");
  const [stock, setStock] = useState("20");
  const [error, setError] = useState("");

  async function addCase(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api(`/admin/models/${phone.id}/cases`, {
        method: "POST", admin: true, body: JSON.stringify({ case_type_id: Number(typeId), stock: Number(stock) }),
      });
      setTypeId(""); onSaved();
    } catch (err) { setError(errText(err)); }
  }

  return (
    <GlassModal onClose={onClose} title={`${phone.name} cases`} variant="wide">
      <div className="admin-form">
        <span className="glass-eyebrow">{brand.name}</span>
        <h2>{phone.name} · cases &amp; stock</h2>
        {cases.length === 0 ? <p>No cases for this phone yet. Add a case type below.</p> : (
          <div className="case-table"><table>
            <thead><tr><th>Case type</th><th>Price ₹</th><th>Discount %</th><th>Customer pays</th><th>Stock</th><th>Visible</th><th /></tr></thead>
            <tbody>{cases.map((p) => <CaseRow key={p.id} p={p} onSaved={onSaved} />)}</tbody>
          </table></div>
        )}
        {missing.length > 0 && (
          <form className="add-case" onSubmit={addCase}>
            <label>Add case type
              <select required value={typeId} onChange={(e) => setTypeId(e.target.value)}>
                <option value="">Choose…</option>
                {missing.map((t) => <option key={t.id} value={t.id}>{t.name} ({money(t.price_cents)})</option>)}
              </select>
            </label>
            <label>Stock<input type="number" min={0} value={stock} onChange={(e) => setStock(e.target.value)} /></label>
            <button className="gbtn solid">Add case</button>
          </form>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </GlassModal>
  );
}

// ---------- Dashboard ----------
type ModalState =
  | { kind: "brand"; brand?: Brand }
  | { kind: "phone"; brand: Brand; phone?: Phone }
  | { kind: "cases"; brandId: number; phoneId: number }
  | { kind: "caseType"; type?: CaseType }
  | null;

const blank = {
  name: "", description: "", price_cents: 49900, discount_percent: 0, brand: "", phone_model: "", style: "",
  image_url: "", stock: 20, active: true, seo_title: "", seo_description: "",
};
type Draft = typeof blank & { id?: number };

export function AdminDashboard() {
  const nav = useNavigate();
  const [tab, setTab] = useState<"catalog" | "types" | "products" | "orders">("catalog");
  const [stats, setStats] = useState<Stats | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [caseTypes, setCaseTypes] = useState<CaseType[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [s, p, o, b, t] = await Promise.all([
        api<Stats>("/admin/stats", { admin: true }),
        api<Product[]>("/admin/products", { admin: true }),
        api<Order[]>("/admin/orders", { admin: true }),
        api<Brand[]>("/admin/brands", { admin: true }),
        api<CaseType[]>("/admin/case-types", { admin: true }),
      ]);
      setStats(s); setProducts(p); setOrders(o); setBrands(b); setCaseTypes(t);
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
  async function remove(path: string, what: string, hint = "") {
    if (!confirm(`Delete ${what}?${hint ? ` ${hint}` : ""}`)) return;
    try { await api(path, { method: "DELETE", admin: true }); setError(""); load(); }
    catch (e) { setError(errText(e)); }
  }
  async function patchOrder(id: number, body: object) {
    await api(`/admin/orders/${id}`, { method: "PATCH", body: JSON.stringify(body), admin: true });
    load();
  }
  const f = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => d && { ...d, [k]: v });
  const draftBrand = brands.find((b) => b.name === draft?.brand);
  const stockOf = (b: Brand, m: Phone) =>
    products.filter((p) => p.brand === b.name && p.phone_model === m.name).reduce((s, p) => s + p.stock, 0);
  const closeModal = () => setModal(null);
  const casesBrand = modal?.kind === "cases" ? brands.find((b) => b.id === modal.brandId) : undefined;
  const casesPhone = modal?.kind === "cases" ? casesBrand?.models.find((m) => m.id === modal.phoneId) : undefined;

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
      {error && <p className="error" role="alert">{error}</p>}
      <div className="tabs" role="tablist">
        {([["catalog", "Brands & phones"], ["types", "Case types"], ["products", "Products"], ["orders", "Orders"]] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      {tab === "catalog" && (
        <>
          <button className="btn small" onClick={() => setModal({ kind: "brand" })}>+ Add brand</button>
          {brands.length === 0 && <p>No brands yet. Add your first brand, e.g. Apple.</p>}
          {brands.map((b) => (
            <section key={b.id} className="brand-admin">
              <header>
                <span className="brand-logo">{b.logo_url ? <img src={b.logo_url} alt="" /> : b.name[0]}</span>
                <div className="grow">
                  <h2>{b.name}</h2>
                  <small>{b.models.length} phone{b.models.length === 1 ? "" : "s"} · {b.products} cases</small>
                </div>
                <button className="btn small" onClick={() => setModal({ kind: "phone", brand: b })}>+ Add phone</button>
                <button className="btn small ghost" onClick={() => setModal({ kind: "brand", brand: b })}>Edit</button>
                <button className="btn small ghost" onClick={() => remove(`/admin/brands/${b.id}`, `the brand ${b.name}`, "Its phones are deleted too.")}>Delete</button>
              </header>
              {b.models.length === 0 ? <p className="muted">No phones yet.</p> : (
                <div className="phone-grid">
                  {b.models.map((m) => {
                    const stock = stockOf(b, m);
                    return (
                      <article key={m.id} className="phone-tile">
                        <div className="phone-img">
                          {m.image_url ? <img src={m.image_url} alt="" loading="lazy" /> : <span className="missing">Image needed</span>}
                          {m.model_url && <span className="badge3d">3D</span>}
                        </div>
                        <strong>{m.name}</strong>
                        <small>{m.products} case{m.products === 1 ? "" : "s"} · <span className={stock < 10 ? "warn" : ""}>{stock} in stock</span></small>
                        <div className="phone-actions">
                          <button onClick={() => setModal({ kind: "cases", brandId: b.id, phoneId: m.id })}>Cases &amp; stock</button>
                          <button onClick={() => setModal({ kind: "phone", brand: b, phone: m })}>Edit</button>
                          <button onClick={() => remove(`/admin/models/${m.id}`, m.name)}>Delete</button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
        </>
      )}

      {tab === "types" && (
        <>
          <button className="btn small" onClick={() => setModal({ kind: "caseType" })}>+ Add case type</button>
          <div className="tablewrap"><table>
            <thead><tr><th>Case type</th><th>Description</th><th>Default price</th><th>Products</th><th /></tr></thead>
            <tbody>
              {caseTypes.map((t) => (
                <tr key={t.id}>
                  <td><b>{t.name}</b></td><td>{t.description}</td><td>{money(t.price_cents)}</td><td>{t.products}</td>
                  <td className="actions">
                    <button onClick={() => setModal({ kind: "caseType", type: t })}>Edit</button>
                    <button onClick={() => remove(`/admin/case-types/${t.id}`, `the case type ${t.name}`)}>Delete</button>
                  </td>
                </tr>
              ))}
              {caseTypes.length === 0 && <tr><td colSpan={5}>No case types yet.</td></tr>}
            </tbody>
          </table></div>
        </>
      )}

      {tab === "products" && (
        <>
          <button className="btn small" onClick={() => setDraft({ ...blank, brand: brands[0]?.name ?? "", style: caseTypes[0]?.name ?? "" })}>+ New product</button>
          {draft && (
            <form className="editor" onSubmit={save}>
              <input required placeholder="Name" value={draft.name} onChange={(e) => f("name", e.target.value)} />
              <div className="three">
                <label>Brand
                  <select required value={draft.brand} onChange={(e) => setDraft((d) => d && { ...d, brand: e.target.value, phone_model: "" })}>
                    <option value="">Choose…</option>
                    {brands.map((b) => <option key={b.id}>{b.name}</option>)}
                  </select>
                </label>
                <label>Phone
                  <select required value={draft.phone_model} onChange={(e) => f("phone_model", e.target.value)} disabled={!draftBrand}>
                    <option value="">Choose…</option>
                    {draftBrand?.models.map((m) => <option key={m.id}>{m.name}</option>)}
                  </select>
                </label>
                <label>Case type
                  <select required value={draft.style} onChange={(e) => f("style", e.target.value)}>
                    <option value="">Choose…</option>
                    {caseTypes.map((t) => <option key={t.id}>{t.name}</option>)}
                  </select>
                </label>
              </div>
              <div className="three">
                <label>Price (₹)
                  <input type="number" step="0.01" min={0} value={draft.price_cents / 100}
                    onChange={(e) => f("price_cents", toPaise(e.target.value))} />
                </label>
                <label>Discount (%)
                  <input type="number" min={0} max={90} value={draft.discount_percent}
                    onChange={(e) => f("discount_percent", Math.min(90, Math.max(0, Math.round(Number(e.target.value)))))} />
                  <small>Customer pays {money(salePrice(draft.price_cents, draft.discount_percent))}</small>
                </label>
                <label>Stock
                  <input type="number" min={0} value={draft.stock} onChange={(e) => f("stock", Number(e.target.value))} />
                </label>
              </div>
              <div className="editor-upload">
                <UploadField label="Product photo (otherwise a 3D render is shown)" kind="image" value={draft.image_url} onChange={(u) => f("image_url", u)} />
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
            <thead><tr><th>Name</th><th>Price</th><th>Discount</th><th>Stock</th><th>Status</th><th /></tr></thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{money(p.sale_cents ?? p.price_cents)}{!!p.discount_percent && <><br /><s><small>{money(p.price_cents)}</small></s></>}</td>
                  <td>{p.discount_percent ? `${p.discount_percent}%` : "–"}</td>
                  <td className={p.stock < 10 ? "warn" : ""}>{p.stock}</td>
                  <td>{p.active ? "Live" : "Hidden"}</td>
                  <td className="actions">
                    <button onClick={() => setDraft({ ...blank, ...p, discount_percent: p.discount_percent ?? 0 })}>Edit</button>
                    <button onClick={() => remove(`/admin/products/${p.id}`, `"${p.name}"`, "Hide it instead if it has past orders.")}>Delete</button>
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

      {modal?.kind === "brand" && <BrandModal brand={modal.brand} onClose={closeModal} onSaved={load} />}
      {modal?.kind === "phone" && <PhoneModal brand={modal.brand} phone={modal.phone} caseTypes={caseTypes} onClose={closeModal} onSaved={load} />}
      {modal?.kind === "caseType" && <CaseTypeModal type={modal.type} onClose={closeModal} onSaved={load} />}
      {casesBrand && casesPhone && (
        <CasesModal brand={casesBrand} phone={casesPhone} products={products} caseTypes={caseTypes} onClose={closeModal} onSaved={load} />
      )}
    </div>
  );
}
