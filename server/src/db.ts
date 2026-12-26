import { Pool, neonConfig } from "@neondatabase/serverless";
import ws from "ws";
import bcrypt from "bcryptjs";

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
  `);
}

const slugify = (s: string) =>
  s.toLowerCase().replace(/[+]/g, " plus ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export async function seed() {
  const email = process.env.ADMIN_EMAIL ?? "admin@clearcase.test";
  const password = process.env.ADMIN_PASSWORD ?? "change-me-now";
  // Create the admin once; later password changes in env do not silently overwrite it.
  await query("INSERT INTO admins (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING", [
    email,
    bcrypt.hashSync(password, 10),
  ]);

  const count = Number((await one("SELECT COUNT(*) c FROM products"))!.c);
  if (count > 0) return;

  const styles: [string, string, number][] = [
    ["Crystal Clear", "Ultra-slim case that shows off your phone's original colour with a crisp, glass-like finish.", 49900],
    ["Anti-Yellow Shield", "Premium TPU with UV-resistant coating, so it stays clear and doesn't turn yellow over time.", 69900],
    ["MagSafe Clear", "Built-in magnet ring for strong MagSafe charger and accessory alignment.", 89900],
    ["Shockproof Armor", "Reinforced air-cushion corners that survive drops up to 3 metres, still fully transparent.", 79900],
  ];
  const models: [string, string][] = [
    ["Apple", "iPhone 18 Pro Max"], ["Apple", "iPhone 18 Pro"], ["Apple", "iPhone 18"],
    ["Apple", "iPhone 17 Pro Max"], ["Apple", "iPhone 17 Pro"], ["Apple", "iPhone 17"],
    ["Samsung", "Galaxy S25 Ultra"], ["Samsung", "Galaxy S25+"], ["Samsung", "Galaxy S25"], ["Samsung", "Galaxy A56"],
    ["Xiaomi", "Xiaomi 15 Ultra"], ["Xiaomi", "Xiaomi 15"], ["Xiaomi", "Redmi Note 14 Pro"], ["Xiaomi", "Poco X7 Pro"],
    ["Google", "Pixel 10 Pro"], ["Google", "Pixel 9"],
    ["OnePlus", "OnePlus 13"],
  ];
  await tx(async (q) => {
    for (const [brand, model] of models) {
      for (const [style, desc, price] of styles) {
        const name = `${style} Transparent Case for ${model}`;
        await q(
          `INSERT INTO products (slug,name,description,price_cents,brand,phone_model,style,stock,seo_title,seo_description)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (slug) DO NOTHING`,
          [slugify(name), name, desc, price, brand, model, style, 50, `${name} | ClearCase`,
           `Buy the ${style} clear case for ${model}. ${desc}`.slice(0, 160)]
        );
      }
    }
  });
}
