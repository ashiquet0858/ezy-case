import jwt from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";

const secret = () => process.env.JWT_SECRET ?? "dev-secret-change-me";

export const signToken = (adminId: number) =>
  jwt.sign({ sub: adminId, role: "admin" }, secret(), { expiresIn: "12h" });

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    const payload = jwt.verify(token, secret()) as { role?: string };
    if (payload.role !== "admin") throw new Error("not admin");
    next();
  } catch {
    res.status(401).json({ error: "Unauthorized" });
  }
}
