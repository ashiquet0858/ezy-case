import express, { Router } from "express";
import { z } from "zod";
import { createCaseProducts, one, query, tx, type CaseType } from "./db.js";
import { h, idParam } from "./util.js";

// ---------- Uploads (images and .glb 3D models, stored in Postgres) ----------
const MB = 1024 * 1024;
const LIMITS = { image: 5 * MB, model: 20 * MB } as const;

const uploadUrl = z.string().regex(/^\/api\/uploads\/\d+$/, "Upload the file first");
const optionalUpload = z.union([z.literal(""), uploadUrl]).default("");

/** Identify the file by its first bytes; the client's Content-Type is not trusted. SVG is refused on purpose (it can carry scripts). */
function sniff(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b.toString("ascii", 1, 4) === "PNG") return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (b.toString("ascii", 4, 12) === "ftypavif") return "image/avif";
  if (b.toString("ascii", 0, 4) === "glTF") return "model/gltf-binary";
  return null;
}

const REFERENCED = `EXISTS (SELECT 1 FROM brands WHERE logo_url = '/api/uploads/' || u.id)
  OR EXISTS (SELECT 1 FROM phone_models WHERE image_url = '/api/uploads/' || u.id OR model_url = '/api/uploads/' || u.id)
  OR EXISTS (SELECT 1 FROM products WHERE image_url = '/api/uploads/' || u.id)`;

/** Public: serves an uploaded file. Ids are never reused and files never change, so it caches forever. */
export const publicUploads = Router();
publicUploads.get("/uploads/:id", h(async (req, res) => {
  const row = await one("SELECT mime, data FROM uploads WHERE id = $1", [idParam(req)]);
  if (!row) return res.status(404).json({ error: "Not found" });
  res.set({
    "Content-Type": row.mime,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'",
  });
  res.send(row.data);
}));

/** Mounted behind requireAdmin. */
export const adminCatalog = Router();

adminCatalog.post("/uploads", express.raw({ type: () => true, limit: LIMITS.model }), h(async (req, res) => {
  const kind = req.query.kind === "model" ? "model" : "image";
  const body = req.body as unknown;
  if (!Buffer.isBuffer(body) || body.length === 0) return res.status(400).json({ error: "The file is empty" });
  const mime = sniff(body);
  const ok = kind === "model" ? mime === "model/gltf-binary" : Boolean(mime?.startsWith("image/"));
  if (!ok) return res.status(400).json({ error: kind === "model" ? "The 3D model must be a .glb file" : "The image must be PNG, JPEG, WebP or AVIF" });
  if (body.length > LIMITS[kind]) return res.status(413).json({ error: `File too large (max ${LIMITS[kind] / MB} MB)` });

  // Files uploaded but never saved (cancelled forms, replaced images) are cleaned up after a day.
  await query(`DELETE FROM uploads u WHERE u.created_at < now() - interval '1 day' AND NOT (${REFERENCED})`);
  const row = await one("INSERT INTO uploads (mime, size, data) VALUES ($1, $2, $3) RETURNING id", [mime, body.length, body]);
  res.status(201).json({ url: `/api/uploads/${row!.id}` });
}));

// ---------- Brands ----------
const brandSchema = z.object({
  name: z.string().trim().min(1, "Enter a brand name").max(60),
  logo_url: optionalUpload,
});

const phoneSchema = z.object({
  name: z.string().trim().min(1, "Enter a phone name").max(80),
  image_url: uploadUrl.or(z.literal("").refine(() => false, "A phone image is required")),
  model_url: optionalUpload,
});
const stockField = z.number().int().min(0).max(100_000);
const newPhoneSchema = phoneSchema.extend({
  case_type_ids: z.array(z.number().int()).max(50).default([]),
  stock: stockField.default(20),
});

const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input";

adminCatalog.get("/brands", h(async (_req, res) => {
  const brands = await query(`SELECT b.*, (SELECT COUNT(*)::int FROM products p WHERE p.brand = b.name) products
    FROM brands b ORDER BY b.id`);
  const models = await query(`SELECT m.*, (SELECT COUNT(*)::int FROM products p WHERE p.brand = b.name AND p.phone_model = m.name) products
    FROM phone_models m JOIN brands b ON b.id = m.brand_id ORDER BY m.id`);
  res.json(brands.map((b) => ({ ...b, models: models.filter((m) => m.brand_id === b.id) })));
}));

const brandTaken = async (name: string, exceptId = 0) =>
  Boolean(await one("SELECT 1 FROM brands WHERE lower(name) = lower($1) AND id <> $2", [name, exceptId]));

adminCatalog.post("/brands", h(async (req, res) => {
  const p = brandSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: firstError(p.error) });
  if (await brandTaken(p.data.name)) return res.status(409).json({ error: `${p.data.name} already exists` });
  const row = await one("INSERT INTO brands (name, logo_url) VALUES ($1, $2) RETURNING id", [p.data.name, p.data.logo_url]);
  res.status(201).json({ id: row!.id });
}));

adminCatalog.put("/brands/:id", h(async (req, res) => {
  const p = brandSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: firstError(p.error) });
  const id = idParam(req);
  if (await brandTaken(p.data.name, id)) return res.status(409).json({ error: `${p.data.name} already exists` });
  const found = await tx(async (q) => {
    const [old] = await q("SELECT name FROM brands WHERE id = $1 FOR UPDATE", [id]);
    if (!old) return false;
    await q("UPDATE brands SET name = $1, logo_url = $2 WHERE id = $3", [p.data.name, p.data.logo_url, id]);
    // Products store the brand by name, so a rename carries over to them.
    if (old.name !== p.data.name) await q("UPDATE products SET brand = $1 WHERE brand = $2", [p.data.name, old.name]);
    return true;
  });
  if (!found) return res.status(404).json({ error: "Not found" });
  res.json({ ok: true });
}));

adminCatalog.delete("/brands/:id", h(async (req, res) => {
  const b = await one(`SELECT b.name, (SELECT COUNT(*)::int FROM products p WHERE p.brand = b.name) products
    FROM brands b WHERE b.id = $1`, [idParam(req)]);
  if (!b) return res.status(404).json({ error: "Not found" });
  if (b.products > 0) return res.status(409).json({ error: `${b.name} still has ${b.products} products. Delete them first, or hide them.` });
  await query("DELETE FROM brands WHERE id = $1", [idParam(req)]);
  res.json({ ok: true });
}));

// ---------- Phone models ----------
const phoneTaken = async (brandId: number, name: string, exceptId = 0) =>
  Boolean(await one("SELECT 1 FROM phone_models WHERE brand_id = $1 AND lower(name) = lower($2) AND id <> $3", [brandId, name, exceptId]));

adminCatalog.post("/brands/:id/models", h(async (req, res) => {
  const p = newPhoneSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: firstError(p.error) });
  const d = p.data;
  const brand = await one("SELECT id, name FROM brands WHERE id = $1", [idParam(req)]);
  if (!brand) return res.status(404).json({ error: "Brand not found" });
  if (await phoneTaken(brand.id, d.name)) return res.status(409).json({ error: `${brand.name} ${d.name} already exists` });
  const id = await tx(async (q) => {
    const [row] = await q("INSERT INTO phone_models (brand_id, name, image_url, model_url) VALUES ($1, $2, $3, $4) RETURNING id",
      [brand.id, d.name, d.image_url, d.model_url]);
    if (d.case_type_ids.length) {
      const types = await q("SELECT name, description, price_cents FROM case_types WHERE id = ANY($1::int[]) ORDER BY id", [d.case_type_ids]);
      await createCaseProducts(q, brand.name, d.name, types as CaseType[], d.stock);
    }
    return row.id;
  });
  res.status(201).json({ id });
}));

adminCatalog.put("/models/:id", h(async (req, res) => {
  const p = phoneSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: firstError(p.error) });
  const d = p.data;
  const id = idParam(req);
  const old = await one("SELECT m.brand_id, m.name, b.name brand FROM phone_models m JOIN brands b ON b.id = m.brand_id WHERE m.id = $1", [id]);
  if (!old) return res.status(404).json({ error: "Not found" });
  if (await phoneTaken(old.brand_id, d.name, id)) return res.status(409).json({ error: `${old.brand} ${d.name} already exists` });
  await tx(async (q) => {
    await q("UPDATE phone_models SET name = $1, image_url = $2, model_url = $3 WHERE id = $4", [d.name, d.image_url, d.model_url, id]);
    if (old.name !== d.name)
      await q("UPDATE products SET phone_model = $1 WHERE brand = $2 AND phone_model = $3", [d.name, old.brand, old.name]);
  });
  res.json({ ok: true });
}));

adminCatalog.delete("/models/:id", h(async (req, res) => {
  const m = await one(`SELECT m.name, (SELECT COUNT(*)::int FROM products p WHERE p.brand = b.name AND p.phone_model = m.name) products
    FROM phone_models m JOIN brands b ON b.id = m.brand_id WHERE m.id = $1`, [idParam(req)]);
  if (!m) return res.status(404).json({ error: "Not found" });
  if (m.products > 0) return res.status(409).json({ error: `${m.name} still has ${m.products} products. Delete them first, or hide them.` });
  await query("DELETE FROM phone_models WHERE id = $1", [idParam(req)]);
  res.json({ ok: true });
}));

/** Adds one case type to an existing phone as a new product. */
adminCatalog.post("/models/:id/cases", h(async (req, res) => {
  const p = z.object({ case_type_id: z.number().int(), stock: stockField.default(20) }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: firstError(p.error) });
  const m = await one("SELECT m.name, b.name brand FROM phone_models m JOIN brands b ON b.id = m.brand_id WHERE m.id = $1", [idParam(req)]);
  const t = await one("SELECT name, description, price_cents FROM case_types WHERE id = $1", [p.data.case_type_id]);
  if (!m || !t) return res.status(404).json({ error: "Not found" });
  if (await one("SELECT 1 FROM products WHERE brand = $1 AND phone_model = $2 AND style = $3", [m.brand, m.name, t.name]))
    return res.status(409).json({ error: `${m.name} already has a ${t.name} case` });
  await tx((q) => createCaseProducts(q, m.brand, m.name, [t as CaseType], p.data.stock));
  res.status(201).json({ ok: true });
}));

// ---------- Case types (Crystal Clear, Shockproof, ...) ----------
const caseTypeSchema = z.object({
  name: z.string().trim().min(1, "Enter a case type name").max(60),
  description: z.string().trim().max(500).default(""),
  price_cents: z.number().int().min(0).max(100_000_000),
});

adminCatalog.get("/case-types", h(async (_req, res) => res.json(await query(
  `SELECT t.*, (SELECT COUNT(*)::int FROM products p WHERE p.style = t.name) products FROM case_types t ORDER BY t.id`))));

const typeTaken = async (name: string, exceptId = 0) =>
  Boolean(await one("SELECT 1 FROM case_types WHERE lower(name) = lower($1) AND id <> $2", [name, exceptId]));

adminCatalog.post("/case-types", h(async (req, res) => {
  const p = caseTypeSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: firstError(p.error) });
  if (await typeTaken(p.data.name)) return res.status(409).json({ error: `${p.data.name} already exists` });
  const row = await one("INSERT INTO case_types (name, description, price_cents) VALUES ($1, $2, $3) RETURNING id",
    [p.data.name, p.data.description, p.data.price_cents]);
  res.status(201).json({ id: row!.id });
}));

/** The price here is the default for new products; existing products keep their own price. */
adminCatalog.put("/case-types/:id", h(async (req, res) => {
  const p = caseTypeSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: firstError(p.error) });
  const id = idParam(req);
  if (await typeTaken(p.data.name, id)) return res.status(409).json({ error: `${p.data.name} already exists` });
  const found = await tx(async (q) => {
    const [old] = await q("SELECT name FROM case_types WHERE id = $1 FOR UPDATE", [id]);
    if (!old) return false;
    await q("UPDATE case_types SET name = $1, description = $2, price_cents = $3 WHERE id = $4",
      [p.data.name, p.data.description, p.data.price_cents, id]);
    if (old.name !== p.data.name) await q("UPDATE products SET style = $1 WHERE style = $2", [p.data.name, old.name]);
    return true;
  });
  if (!found) return res.status(404).json({ error: "Not found" });
  res.json({ ok: true });
}));

adminCatalog.delete("/case-types/:id", h(async (req, res) => {
  const t = await one(`SELECT t.name, (SELECT COUNT(*)::int FROM products p WHERE p.style = t.name) products
    FROM case_types t WHERE t.id = $1`, [idParam(req)]);
  if (!t) return res.status(404).json({ error: "Not found" });
  if (t.products > 0) return res.status(409).json({ error: `${t.products} products use ${t.name}. Delete them first, or hide them.` });
  await query("DELETE FROM case_types WHERE id = $1", [idParam(req)]);
  res.json({ ok: true });
}));

// ---------- Quick edit: price, discount, stock, visibility ----------
const quickEditSchema = z.object({
  price_cents: z.number().int().min(0).max(100_000_000).optional(),
  discount_percent: z.number().int().min(0).max(90).optional(),
  stock: stockField.optional(),
  active: z.boolean().optional(),
}).strict();
const QUICK_COLUMNS = ["price_cents", "discount_percent", "stock", "active"] as const;

adminCatalog.patch("/products/:id", h(async (req, res) => {
  const p = quickEditSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: firstError(p.error) });
  // Column names come from the fixed list above, never from the request.
  const cols = QUICK_COLUMNS.filter((c) => p.data[c] !== undefined);
  if (!cols.length) return res.status(400).json({ error: "Nothing to update" });
  const row = await one(
    `UPDATE products SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(", ")} WHERE id = $${cols.length + 1} RETURNING *`,
    [...cols.map((c) => p.data[c]), idParam(req)]);
  if (!row) return res.status(404).json({ error: "Not found" });
  res.json(row);
}));
