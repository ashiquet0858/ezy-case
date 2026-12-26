import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import { migrate, seed } from "./db.js";
import router from "./routes.js";

if (process.env.NODE_ENV === "production") {
  const weak = !process.env.JWT_SECRET || process.env.JWT_SECRET.startsWith("change-me") || !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD === "change-me-now";
  if (weak) {
    console.error("Refusing to start: set a real JWT_SECRET and ADMIN_PASSWORD in production.");
    process.exit(1);
  }
}

await migrate();
await seed();
const app = express();
app.use(cors({ origin: process.env.CLIENT_URL ?? "http://localhost:5173" }));
app.use(express.json());
app.use("/api", router);

// In production, serve the built React app from the same server.
const clientDist = path.resolve(process.cwd(), "../client/dist");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("*", (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
}

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => console.log(`API on http://localhost:${port}`));
