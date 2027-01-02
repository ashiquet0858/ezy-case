import type { NextFunction, Request, RequestHandler, Response } from "express";

/** Express 4 does not catch rejected promises, so wrap every async handler. */
export const h = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next: NextFunction) => { fn(req, res).catch(next); };

export const slugify = (s: string) =>
  s.toLowerCase().replace(/[+]/g, " plus ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Positive integer route id, or 0 (which never matches a row) for anything else. */
export const idParam = (req: Request) => {
  const n = Number(req.params.id);
  return Number.isInteger(n) && n > 0 ? n : 0;
};
