# ezy liquid object

An online store that sells transparent phone cases only. React + TypeScript frontend, Express + TypeScript API, SQLite database, admin dashboard, optional Stripe checkout.

## Features
- Shop flow: pick a brand, then a model (e.g. Apple → iPhone 18 Pro Max), then a case style
- Liquid Glass design, light and dark themes, adjustable glass transparency
- Mobile friendly: glass bottom tab bar, bottom-sheet dialogs
- Glass cart panel, quick view, SEO titles and descriptions per product
- Admin area: products (price, stock, SEO), orders and statuses, stats
- Checkout: Stripe Checkout when `STRIPE_SECRET_KEY` is set, otherwise pay on delivery

## Run it
Requires Node 22 or newer and a Postgres database (Neon works well). Put its connection string in `server/.env` as `DATABASE_URL`.

```bash
npm install
cp server/.env.example server/.env   # then edit the secrets
npm run dev
```

- Shop: http://localhost:5173
- Admin: http://localhost:5173/admin/login (credentials come from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `server/.env`)

Production: `npm run build && npm start` (the API also serves the built client).

## Before going live
- Change `JWT_SECRET`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`
- Add a Stripe webhook (payment is currently confirmed when the customer returns to the site)
- Replace the sample catalog and drawn placeholder images with real products and photos

## Deploy on Render
1. Push this repo to GitHub.
2. In Render: **New → Blueprint**, pick the repo. `render.yaml` sets everything up (free plan works).
3. When asked, fill in `DATABASE_URL` (your Neon connection string), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `CLIENT_URL` (your `https://<name>.onrender.com` address). `STRIPE_SECRET_KEY` is optional.
4. Tables are created and the sample catalog is seeded automatically on first start. The server refuses to start in production with the default secrets.
