import { Pool, neonConfig } from "@neondatabase/serverless";
import ws from "ws";
import bcrypt from "bcryptjs";
import { slugify } from "./util.js";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Put your Postgres connection string in server/.env");
  process.exit(1);
}


// Talks to Postgres over WebSocket (port 443), which also works behind firewalls that block port 5432.
neonConfig.webSocketConstructor = ws;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 30_000,
});
pool.on("error", (e) => console.error("Postgres pool error:", e.message));

export type Row = Record<string, any>;

export async function query(sql: string, params: unknown[] = []): Promise<Row[]> {
  return (await pool.query(sql, params as any[])).rows;
}
export async function one(sql: string, params: unknown[] = []): Promise<Row | undefined> {
  return (await query(sql, params))[0];
}

/** Run several statements atomically. */
export async function tx<T>(fn: (q: (sql: string, params?: unknown[]) => Promise<Row[]>) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const out = await fn(async (sql, params = []) => (await client.query(sql, params as any[])).rows);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function migrate() {
  await pool.query(`
  CREATE TABLE IF NOT EXISTS products (
    id SERIAL PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price_cents INTEGER NOT NULL,
    brand TEXT NOT NULL,
    phone_model TEXT NOT NULL,
    style TEXT NOT NULL DEFAULT 'Ultra Thin',
    image_url TEXT NOT NULL DEFAULT '',
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    seo_title TEXT NOT NULL DEFAULT '',
    seo_description TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    email TEXT NOT NULL,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    total_cents INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    payment_method TEXT NOT NULL,
    paid BOOLEAN NOT NULL DEFAULT FALSE,
    stripe_session TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS order_items (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    price_cents INTEGER NOT NULL,
    qty INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admins (
    id SERIAL PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS products_brand_idx ON products (brand, phone_model);
  CREATE TABLE IF NOT EXISTS brands (
    id SERIAL PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    logo_url TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS phone_models (
    id SERIAL PRIMARY KEY,
    brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    image_url TEXT NOT NULL DEFAULT '',
    model_url TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (brand_id, name)
  );
  CREATE TABLE IF NOT EXISTS case_types (
    id SERIAL PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  -- Discount in whole percent; sale_cents is what the customer actually pays.
  ALTER TABLE products ADD COLUMN IF NOT EXISTS discount_percent INTEGER NOT NULL DEFAULT 0
    CHECK (discount_percent BETWEEN 0 AND 90);
  ALTER TABLE products ADD COLUMN IF NOT EXISTS sale_cents INTEGER
    GENERATED ALWAYS AS (price_cents * (100 - discount_percent) / 100) STORED;
  -- Uploaded images and 3D models live in the database: Render's disk is wiped on every deploy.
  CREATE TABLE IF NOT EXISTS uploads (
    id SERIAL PRIMARY KEY,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    data BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  `);
}

/** Starting case types: [name, description, price in paise]. Admins manage them afterwards. */
const CASE_STYLES: [string, string, number][] = [
  ["Crystal Clear", "Ultra-slim case that shows off your phone's original colour with a crisp, glass-like finish.", 49900],
  ["Anti-Yellow Shield", "Premium TPU with UV-resistant coating, so it stays clear and doesn't turn yellow over time.", 69900],
  ["MagSafe Clear", "Built-in magnet ring for strong MagSafe charger and accessory alignment.", 89900],
  ["Shockproof Armor", "Reinforced air-cushion corners that survive drops up to 3 metres, still fully transparent.", 79900],
];

type Q = (sql: string, params?: unknown[]) => Promise<Row[]>;

export type CaseType = { name: string; description: string; price_cents: number };

/** Inserts one active product per case type for a phone. */
export async function createCaseProducts(q: Q, brand: string, model: string, types: CaseType[], stock: number) {
  for (const { name: style, description: desc, price_cents: price } of types) {
    const name = `${style} Transparent Case for ${model}`;
    let slug = slugify(name), n = 1;
    while ((await q("SELECT 1 FROM products WHERE slug = $1", [slug])).length) slug = `${slugify(name)}-${++n}`;
    await q(
      `INSERT INTO products (slug,name,description,price_cents,brand,phone_model,style,stock,seo_title,seo_description)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [slug, name, desc, price, brand, model, style, stock, `${name} | ezy liquid object`,
       `Buy the ${style} clear case for ${model}. ${desc}`.slice(0, 160)]
    );
  }
}

export async function seed() {
  const email = process.env.ADMIN_EMAIL ?? "admin@clearcase.test";
  const password = process.env.ADMIN_PASSWORD ?? "change-me-now";
  // Create the admin once; later password changes in env do not silently overwrite it.
  await query("INSERT INTO admins (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING", [
    email,
    bcrypt.hashSync(password, 10),
  ]);

  if (!(await one("SELECT 1 FROM case_types LIMIT 1"))) {
    for (const [name, description, price] of CASE_STYLES)
      await query("INSERT INTO case_types (name, description, price_cents) VALUES ($1, $2, $3) ON CONFLICT (name) DO NOTHING", [name, description, price]);
  }
  const count = Number((await one("SELECT COUNT(*) c FROM products"))!.c);
  if (count === 0) await seedProducts();

  // Every brand / phone that products refer to gets a row, so older databases show up in the admin.
  await query(`INSERT INTO brands (name) SELECT brand FROM products GROUP BY brand ORDER BY MIN(id) ON CONFLICT (name) DO NOTHING`);
  await query(`INSERT INTO phone_models (brand_id, name)
    SELECT b.id, p.phone_model FROM products p JOIN brands b ON b.name = p.brand
    GROUP BY b.id, p.phone_model ORDER BY MIN(p.id) ON CONFLICT (brand_id, name) DO NOTHING`);
  await query(`INSERT INTO case_types (name, price_cents) SELECT style, MIN(price_cents) FROM products
    GROUP BY style ORDER BY MIN(id) ON CONFLICT (name) DO NOTHING`);
}

async function seedProducts() {
  const models: [string, string][] = [
    ["Apple", "iPhone 18 Pro Max"], ["Apple", "iPhone 18 Pro"], ["Apple", "iPhone 18"],
    ["Apple", "iPhone 17 Pro Max"], ["Apple", "iPhone 17 Pro"], ["Apple", "iPhone 17"],
    ["Samsung", "Galaxy S25 Ultra"], ["Samsung", "Galaxy S25+"], ["Samsung", "Galaxy S25"], ["Samsung", "Galaxy A56"],
    ["Xiaomi", "Xiaomi 15 Ultra"], ["Xiaomi", "Xiaomi 15"], ["Xiaomi", "Redmi Note 14 Pro"], ["Xiaomi", "Poco X7 Pro"],
    ["Google", "Pixel 10 Pro"], ["Google", "Pixel 9"],
    ["OnePlus", "OnePlus 13"],
  ];
  await tx(async (q) => {
    const types = CASE_STYLES.map(([name, description, price_cents]) => ({ name, description, price_cents }));
    for (const [brand, model] of models) await createCaseProducts(q, brand, model, types, 50);
  });
}
