import type { RequestHandler } from "express";

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({
    message: "This endpoint does not exist.",
    code: "NOT_FOUND",
  });
};
