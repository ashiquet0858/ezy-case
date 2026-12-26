import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import Stripe from "stripe";
import { db } from "./db.js";
import { requireAdmin, signToken } from "./auth.js";

type Row = Record<string, any>;
const router = Router();
const stripe = () =>
  process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

const toProduct = (r: Row) => ({ ...r, active: !!r.active });

// ---------- Public catalog ----------
router.get("/products", (req, res) => {
  const { brand, model, style, q } = req.query as Record<string, string | undefined>;
  const where = ["active = 1"];
  const args: string[] = [];
  if (brand) { where.push("brand = ?"); args.push(brand); }
  if (model) { where.push("phone_model = ?"); args.push(model); }
  if (style) { where.push("style = ?"); args.push(style); }
  if (q) { where.push("(name LIKE ? OR description LIKE ?)"); args.push(`%${q}%`, `%${q}%`); }
  const rows = db.prepare(`SELECT * FROM products WHERE ${where.join(" AND ")} ORDER BY id`).all(...args) as Row[];
  res.json(rows.map(toProduct));
});

router.get("/filters", (_req, res) => {
  const col = (c: string) =>
    (db.prepare(`SELECT DISTINCT ${c} v FROM products WHERE active = 1 ORDER BY v`).all() as Row[]).map((r) => r.v);
  const models = db.prepare("SELECT DISTINCT brand, phone_model FROM products WHERE active = 1 ORDER BY brand, phone_model").all();
  res.json({ brands: col("brand"), styles: col("style"), models });
});

router.get("/brands", (_req, res) =>
  res.json(db.prepare(`SELECT brand, COUNT(DISTINCT phone_model) models FROM products WHERE active = 1
    GROUP BY brand ORDER BY MIN(id)`).all()));

router.get("/brands/:brand/models", (req, res) =>
  res.json(db.prepare(`SELECT phone_model, COUNT(*) styles, MIN(price_cents) from_cents FROM products
    WHERE active = 1 AND brand = ? GROUP BY phone_model ORDER BY MIN(id)`).all(req.params.brand)));

router.get("/products/:slug", (req, res) => {
  const row = db.prepare("SELECT * FROM products WHERE slug = ? AND active = 1").get(req.params.slug) as Row | undefined;
  if (!row) return res.status(404).json({ error: "Not found" });
  res.json(toProduct(row));
});

// ---------- Checkout ----------
const checkoutSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email(),
  address: z.string().min(5).max(500),
  items: z.array(z.object({ productId: z.number().int(), qty: z.number().int().min(1).max(20) })).min(1),
});

router.post("/checkout", async (req, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid order", details: parsed.error.flatten() });
  const { name, email, address, items } = parsed.data;

  // Prices always come from the database, never from the client.
  const lines: { p: Row; qty: number }[] = [];
  for (const it of items) {
    const p = db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(it.productId) as Row | undefined;
    if (!p) return res.status(400).json({ error: `Product ${it.productId} unavailable` });
    if (p.stock < it.qty) return res.status(400).json({ error: `Only ${p.stock} left of ${p.name}` });
    lines.push({ p, qty: it.qty });
  }
  const total = lines.reduce((s, l) => s + l.p.price_cents * l.qty, 0);
  const s = stripe();
  const method = s ? "card" : "pay_on_delivery";

  db.exec("BEGIN");
  let orderId: number;
  try {
    orderId = Number(
      db.prepare("INSERT INTO orders (email,name,address,total_cents,payment_method) VALUES (?,?,?,?,?)")
        .run(email, name, address, total, method).lastInsertRowid
    );
    for (const { p, qty } of lines) {
      db.prepare("INSERT INTO order_items (order_id,product_id,name,price_cents,qty) VALUES (?,?,?,?,?)")
        .run(orderId, p.id, p.name, p.price_cents, qty);
      db.prepare("UPDATE products SET stock = stock - ? WHERE id = ?").run(qty, p.id);
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  if (!s) return res.json({ orderId, mode: "pay_on_delivery" });

  try {
    const clientUrl = process.env.CLIENT_URL ?? "http://localhost:5173";
    const session = await s.checkout.sessions.create({
      mode: "payment",
      customer_email: email,
      line_items: lines.map(({ p, qty }) => ({
        quantity: qty,
        price_data: { currency: "usd", unit_amount: p.price_cents, product_data: { name: p.name } },
      })),
      success_url: `${clientUrl}/order/success?order=${orderId}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/cart`,
      metadata: { orderId: String(orderId) },
    });
    db.prepare("UPDATE orders SET stripe_session = ? WHERE id = ?").run(session.id, orderId);
    res.json({ orderId, mode: "card", url: session.url });
  } catch (e) {
    console.error(e);
    res.status(502).json({ error: "Payment provider error" });
  }
});

router.get("/checkout/confirm", async (req, res) => {
  const sessionId = String(req.query.session_id ?? "");
  const s = stripe();
  if (!s || !sessionId) return res.status(400).json({ error: "Bad request" });
  try {
    const session = await s.checkout.sessions.retrieve(sessionId);
    const paid = session.payment_status === "paid";
    if (paid) db.prepare("UPDATE orders SET paid = 1, status = 'processing' WHERE stripe_session = ?").run(sessionId);
    res.json({ paid });
  } catch {
    res.status(400).json({ error: "Could not verify payment" });
  }
});

// ---------- Admin ----------
router.post("/admin/login", (req, res) => {
  const { email, password } = req.body ?? {};
  const a = db.prepare("SELECT * FROM admins WHERE email = ?").get(String(email ?? "")) as Row | undefined;
  if (!a || !bcrypt.compareSync(String(password ?? ""), a.password_hash))
    return res.status(401).json({ error: "Wrong email or password" });
  res.json({ token: signToken(a.id) });
});

const admin = Router();
admin.use(requireAdmin);

const productSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(""),
  price_cents: z.number().int().min(0),
  brand: z.string().min(1),
  phone_model: z.string().min(1),
  style: z.string().min(1),
  image_url: z.string().default(""),
  stock: z.number().int().min(0),
  active: z.boolean().default(true),
  seo_title: z.string().default(""),
  seo_description: z.string().max(200).default(""),
});
const slugify = (s: string) => s.toLowerCase().replace(/[+]/g, " plus ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

admin.get("/products", (_req, res) =>
  res.json((db.prepare("SELECT * FROM products ORDER BY id DESC").all() as Row[]).map(toProduct)));

admin.post("/products", (req, res) => {
  const p = productSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid product", details: p.error.flatten() });
  const d = p.data;
  let slug = slugify(d.name), n = 1;
  while (db.prepare("SELECT 1 FROM products WHERE slug = ?").get(slug)) slug = `${slugify(d.name)}-${++n}`;
  const r = db.prepare(`INSERT INTO products
    (slug,name,description,price_cents,brand,phone_model,style,image_url,stock,active,seo_title,seo_description)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(slug, d.name, d.description, d.price_cents, d.brand, d.phone_model, d.style, d.image_url, d.stock, d.active ? 1 : 0, d.seo_title, d.seo_description);
  res.status(201).json({ id: Number(r.lastInsertRowid), slug });
});

admin.put("/products/:id", (req, res) => {
  const p = productSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid product", details: p.error.flatten() });
  const d = p.data;
  const r = db.prepare(`UPDATE products SET name=?,description=?,price_cents=?,brand=?,phone_model=?,style=?,
    image_url=?,stock=?,active=?,seo_title=?,seo_description=? WHERE id=?`)
    .run(d.name, d.description, d.price_cents, d.brand, d.phone_model, d.style, d.image_url, d.stock, d.active ? 1 : 0, d.seo_title, d.seo_description, Number(req.params.id));
  if (!r.changes) return res.status(404).json({ error: "Not found" });
  res.json({ ok: true });
});

admin.delete("/products/:id", (req, res) => {
  db.prepare("DELETE FROM products WHERE id = ?").run(Number(req.params.id));
  res.json({ ok: true });
});

admin.get("/orders", (_req, res) => {
  const orders = db.prepare("SELECT * FROM orders ORDER BY id DESC").all() as Row[];
  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?");
  res.json(orders.map((o) => ({ ...o, paid: !!o.paid, items: items.all(o.id) })));
});

admin.patch("/orders/:id", (req, res) => {
  const body = z.object({
    status: z.enum(["new", "processing", "shipped", "delivered", "cancelled"]).optional(),
    paid: z.boolean().optional(),
  }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid" });
  const id = Number(req.params.id);
  if (body.data.status) db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(body.data.status, id);
  if (body.data.paid !== undefined) db.prepare("UPDATE orders SET paid = ? WHERE id = ?").run(body.data.paid ? 1 : 0, id);
  res.json({ ok: true });
});

admin.get("/stats", (_req, res) => {
  const one = (sql: string) => db.prepare(sql).get() as Row;
  res.json({
    orders: one("SELECT COUNT(*) c FROM orders").c,
    revenue_cents: one("SELECT COALESCE(SUM(total_cents),0) c FROM orders WHERE status != 'cancelled'").c,
    products: one("SELECT COUNT(*) c FROM products").c,
    lowStock: one("SELECT COUNT(*) c FROM products WHERE stock < 10 AND active = 1").c,
  });
});

router.use("/admin", admin);
export default router;
