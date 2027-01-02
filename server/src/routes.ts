import { Router, type NextFunction, type Request, type Response } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import Stripe from "stripe";
import { one, query, tx, type Row } from "./db.js";
import { requireAdmin, signToken } from "./auth.js";
import { adminCatalog, publicUploads } from "./catalog.js";
import { h, slugify } from "./util.js";

const router = Router();
const stripe = () =>
  process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

class CheckoutError extends Error {}

router.use(publicUploads);

// ---------- Public catalog ----------
router.get("/products", h(async (req, res) => {
  const { brand, model, style, q } = req.query as Record<string, string | undefined>;
  const where = ["active = TRUE"];
  const args: string[] = [];
  const add = (cond: string, ...vals: string[]) => {
    let c = cond;
    for (const v of vals) { args.push(v); c = c.replace("?", `$${args.length}`); }
    where.push(c);
  };
  if (brand) add("brand = ?", brand);
  if (model) add("phone_model = ?", model);
  if (style) add("style = ?", style);
  if (q) add("(name ILIKE ? OR description ILIKE ?)", `%${q}%`, `%${q}%`);
  res.json(await query(`SELECT * FROM products WHERE ${where.join(" AND ")} ORDER BY id`, args));
}));

router.get("/filters", h(async (_req, res) => {
  const col = async (c: "brand" | "style") =>
    (await query(`SELECT DISTINCT ${c} v FROM products WHERE active = TRUE ORDER BY v`)).map((r) => r.v);
  const models = await query("SELECT DISTINCT brand, phone_model FROM products WHERE active = TRUE ORDER BY brand, phone_model");
  res.json({ brands: await col("brand"), styles: await col("style"), models });
}));

router.get("/brands", h(async (_req, res) =>
  res.json(await query(`SELECT p.brand, COUNT(DISTINCT p.phone_model)::int models, COALESCE(b.logo_url, '') logo_url
    FROM products p LEFT JOIN brands b ON b.name = p.brand WHERE p.active = TRUE
    GROUP BY p.brand, b.logo_url ORDER BY MIN(p.id)`))));

router.get("/brands/:brand/models", h(async (req, res) =>
  res.json(await query(`SELECT p.phone_model, COUNT(*)::int styles, MIN(p.sale_cents) from_cents,
      COALESCE(m.image_url, '') image_url, COALESCE(m.model_url, '') model_url
    FROM products p LEFT JOIN brands b ON b.name = p.brand LEFT JOIN phone_models m ON m.brand_id = b.id AND m.name = p.phone_model
    WHERE p.active = TRUE AND p.brand = $1 GROUP BY p.phone_model, m.image_url, m.model_url ORDER BY MIN(p.id)`, [req.params.brand]))));

router.get("/products/:slug", h(async (req, res) => {
  const row = await one(`SELECT p.*, COALESCE(m.model_url, '') model_url, COALESCE(m.image_url, '') model_image_url
    FROM products p LEFT JOIN brands b ON b.name = p.brand LEFT JOIN phone_models m ON m.brand_id = b.id AND m.name = p.phone_model
    WHERE p.slug = $1 AND p.active = TRUE`, [req.params.slug]);
  if (!row) return res.status(404).json({ error: "Not found" });
  res.json(row);
}));

// ---------- Checkout ----------
const checkoutSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email(),
  address: z.string().min(5).max(500),
  items: z.array(z.object({ productId: z.number().int(), qty: z.number().int().min(1).max(20) })).min(1),
});

router.post("/checkout", h(async (req, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid order", details: parsed.error.flatten() });
  const { name, email, address, items } = parsed.data;
  const s = stripe();
  const method = s ? "card" : "pay_on_delivery";

  // Prices come from the database, never the client. Stock is decremented with a guarded UPDATE
  // inside one transaction, so two buyers cannot both take the last unit.
  type Line = { p: Row; qty: number };
  let result: { orderId: number; lines: Line[] };
  try {
    result = await tx(async (q) => {
      const lines: Line[] = [];
      for (const it of items) {
        const [p] = await q("SELECT * FROM products WHERE id = $1 AND active = TRUE", [it.productId]);
        if (!p) throw new CheckoutError(`Product ${it.productId} unavailable`);
        const upd = await q("UPDATE products SET stock = stock - $1 WHERE id = $2 AND stock >= $1 RETURNING stock", [it.qty, it.productId]);
        if (!upd.length) throw new CheckoutError(`Not enough stock for ${p.name}`);
        lines.push({ p, qty: it.qty });
      }
      const total = lines.reduce((sum, l) => sum + l.p.sale_cents * l.qty, 0);
      const [order] = await q(
        "INSERT INTO orders (email,name,address,total_cents,payment_method) VALUES ($1,$2,$3,$4,$5) RETURNING id",
        [email, name, address, total, method]
      );
      for (const { p, qty } of lines)
        await q("INSERT INTO order_items (order_id,product_id,name,price_cents,qty) VALUES ($1,$2,$3,$4,$5)", [order.id, p.id, p.name, p.sale_cents, qty]);
      return { orderId: order.id as number, lines };
    });
  } catch (e) {
    if (e instanceof CheckoutError) return res.status(400).json({ error: e.message });
    throw e;
  }
  const { orderId, lines } = result;

  if (!s) return res.json({ orderId, mode: "pay_on_delivery" });

  try {
    const clientUrl = process.env.CLIENT_URL ?? "http://localhost:5173";
    const session = await s.checkout.sessions.create({
      mode: "payment",
      customer_email: email,
      line_items: lines.map(({ p, qty }) => ({
        quantity: qty,
        price_data: { currency: "inr", unit_amount: p.sale_cents, product_data: { name: p.name } },
      })),
      success_url: `${clientUrl}/order/success?order=${orderId}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/cart`,
      metadata: { orderId: String(orderId) },
    });
    await query("UPDATE orders SET stripe_session = $1 WHERE id = $2", [session.id, orderId]);
    res.json({ orderId, mode: "card", url: session.url });
  } catch (e) {
    console.error(e);
    res.status(502).json({ error: "Payment provider error" });
  }
}));

router.get("/checkout/confirm", h(async (req, res) => {
  const sessionId = String(req.query.session_id ?? "");
  const s = stripe();
  if (!s || !sessionId) return res.status(400).json({ error: "Bad request" });
  try {
    const session = await s.checkout.sessions.retrieve(sessionId);
    const paid = session.payment_status === "paid";
    if (paid) await query("UPDATE orders SET paid = TRUE, status = 'processing' WHERE stripe_session = $1", [sessionId]);
    res.json({ paid });
  } catch {
    res.status(400).json({ error: "Could not verify payment" });
  }
}));

// ---------- Admin ----------
router.post("/admin/login", h(async (req, res) => {
  const { email, password } = req.body ?? {};
  const a = await one("SELECT * FROM admins WHERE email = $1", [String(email ?? "")]);
  if (!a || !bcrypt.compareSync(String(password ?? ""), a.password_hash))
    return res.status(401).json({ error: "Wrong email or password" });
  res.json({ token: signToken(a.id) });
}));

const admin = Router();
admin.use(requireAdmin);

const productSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(""),
  price_cents: z.number().int().min(0),
  discount_percent: z.number().int().min(0).max(90).default(0),
  brand: z.string().min(1),
  phone_model: z.string().min(1),
  style: z.string().min(1),
  image_url: z.string().default(""),
  stock: z.number().int().min(0),
  active: z.boolean().default(true),
  seo_title: z.string().default(""),
  seo_description: z.string().max(200).default(""),
});

admin.get("/products", h(async (_req, res) => res.json(await query("SELECT * FROM products ORDER BY id DESC"))));

admin.post("/products", h(async (req, res) => {
  const p = productSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid product", details: p.error.flatten() });
  const d = p.data;
  let slug = slugify(d.name), n = 1;
  while (await one("SELECT 1 FROM products WHERE slug = $1", [slug])) slug = `${slugify(d.name)}-${++n}`;
  const row = await one(
    `INSERT INTO products (slug,name,description,price_cents,brand,phone_model,style,image_url,stock,active,seo_title,seo_description,discount_percent)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [slug, d.name, d.description, d.price_cents, d.brand, d.phone_model, d.style, d.image_url, d.stock, d.active, d.seo_title, d.seo_description, d.discount_percent]
  );
  res.status(201).json({ id: row!.id, slug });
}));

admin.put("/products/:id", h(async (req, res) => {
  const p = productSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: "Invalid product", details: p.error.flatten() });
  const d = p.data;
  const rows = await query(
    `UPDATE products SET name=$1,description=$2,price_cents=$3,brand=$4,phone_model=$5,style=$6,
       image_url=$7,stock=$8,active=$9,seo_title=$10,seo_description=$11,discount_percent=$12 WHERE id=$13 RETURNING id`,
    [d.name, d.description, d.price_cents, d.brand, d.phone_model, d.style, d.image_url, d.stock, d.active, d.seo_title, d.seo_description, d.discount_percent, Number(req.params.id)]
  );
  if (!rows.length) return res.status(404).json({ error: "Not found" });
  res.json({ ok: true });
}));

admin.delete("/products/:id", h(async (req, res) => {
  await query("DELETE FROM products WHERE id = $1", [Number(req.params.id)]);
  res.json({ ok: true });
}));

admin.get("/orders", h(async (_req, res) => {
  const orders = await query("SELECT * FROM orders ORDER BY id DESC");
  const items = await query("SELECT * FROM order_items WHERE order_id = ANY($1::int[])", [orders.map((o) => o.id)]);
  res.json(orders.map((o) => ({ ...o, items: items.filter((i) => i.order_id === o.id) })));
}));

admin.patch("/orders/:id", h(async (req, res) => {
  const body = z.object({
    status: z.enum(["new", "processing", "shipped", "delivered", "cancelled"]).optional(),
    paid: z.boolean().optional(),
  }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid" });
  const id = Number(req.params.id);
  if (body.data.status) await query("UPDATE orders SET status = $1 WHERE id = $2", [body.data.status, id]);
  if (body.data.paid !== undefined) await query("UPDATE orders SET paid = $1 WHERE id = $2", [body.data.paid, id]);
  res.json({ ok: true });
}));

admin.get("/stats", h(async (_req, res) => {
  const orders = await one("SELECT COUNT(*)::int c FROM orders");
  const revenue = await one("SELECT COALESCE(SUM(total_cents),0)::int c FROM orders WHERE status != 'cancelled'");
  const products = await one("SELECT COUNT(*)::int c FROM products");
  const low = await one("SELECT COUNT(*)::int c FROM products WHERE stock < 10 AND active = TRUE");
  res.json({ orders: orders!.c, revenue_cents: revenue!.c, products: products!.c, lowStock: low!.c });
}));

admin.use(adminCatalog);
router.use("/admin", admin);

// Central error handler: log the detail, return a generic message.
router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  // Body-parser errors (file too large, malformed JSON) carry a 4xx status.
  const status = (err as { status?: number })?.status;
  if (status && status >= 400 && status < 500)
    return res.status(status).json({ error: status === 413 ? "File too large (max 20 MB)" : "Bad request" });
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});

export default router;
