import type { NextFunction, Request, Response } from "express";
import { randomUUID } from "node:crypto";

/** Accept an upstream id only when it is a short, safe token; otherwise make a new one. */
const safeId = /^[A-Za-z0-9._:-]{8,64}$/;

export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header("x-request-id");
  req.id = incoming && safeId.test(incoming) ? incoming : randomUUID();
  res.setHeader("X-Request-Id", req.id);
  next();
}
