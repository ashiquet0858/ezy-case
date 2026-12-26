import { DatabaseSync } from "node:sqlite";
import bcrypt from "bcryptjs";

export const db = new DatabaseSync(process.env.DB_PATH ?? "clearcase.db");
db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");

db.exec(`
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL,
  brand TEXT NOT NULL,
  phone_model TEXT NOT NULL,
  style TEXT NOT NULL DEFAULT 'Ultra Thin',
  image_url TEXT NOT NULL DEFAULT '',
  stock INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  total_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  payment_method TEXT NOT NULL,
  paid INTEGER NOT NULL DEFAULT 0,
  stripe_session TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  qty INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL
);
`);

export function seed() {
  const email = process.env.ADMIN_EMAIL ?? "admin@clearcase.test";
  const password = process.env.ADMIN_PASSWORD ?? "change-me-now";
  if (!db.prepare("SELECT 1 FROM admins WHERE email = ?").get(email)) {
    db.prepare("INSERT INTO admins (email, password_hash) VALUES (?, ?)").run(
      email,
      bcrypt.hashSync(password, 10)
    );
  }
  const count = (db.prepare("SELECT COUNT(*) c FROM products").get() as { c: number }).c;
  if (count > 0) return;

  const styles: [string, string, number][] = [
    ["Crystal Clear", "Ultra-slim case that shows off your phone's original colour with a crisp, glass-like finish.", 1499],
    ["Anti-Yellow Shield", "Premium TPU with UV-resistant coating, so it stays clear and doesn't turn yellow over time.", 1999],
    ["MagSafe Clear", "Built-in magnet ring for strong MagSafe charger and accessory alignment.", 2499],
    ["Shockproof Armor", "Reinforced air-cushion corners that survive drops up to 3 metres, still fully transparent.", 2299],
  ];
  const models: [string, string][] = [
    ["Apple", "iPhone 18 Pro Max"], ["Apple", "iPhone 18 Pro"], ["Apple", "iPhone 18"],
    ["Apple", "iPhone 17 Pro Max"], ["Apple", "iPhone 17 Pro"], ["Apple", "iPhone 17"],
    ["Samsung", "Galaxy S25 Ultra"], ["Samsung", "Galaxy S25+"], ["Samsung", "Galaxy S25"], ["Samsung", "Galaxy A56"],
    ["Xiaomi", "Xiaomi 15 Ultra"], ["Xiaomi", "Xiaomi 15"], ["Xiaomi", "Redmi Note 14 Pro"], ["Xiaomi", "Poco X7 Pro"],
    ["Google", "Pixel 10 Pro"], ["Google", "Pixel 9"],
    ["OnePlus", "OnePlus 13"],
  ];
  const ins = db.prepare(`INSERT INTO products
    (slug,name,description,price_cents,brand,phone_model,style,stock,seo_title,seo_description)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  for (const [brand, model] of models) {
    for (const [style, desc, price] of styles) {
      const name = `${style} Transparent Case for ${model}`;
      const slug = name.toLowerCase().replace(/[+]/g, " plus ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      ins.run(slug, name, desc, price, brand, model, style, 50,
        `${name} | ClearCase`,
        `Buy the ${style} clear case for ${model}. ${desc}`.slice(0, 160));
    }
  }
}
