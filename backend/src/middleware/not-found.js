/**
 * @param {import("express").Request} _req
 * @param {import("express").Response} res
 */
export function notFoundHandler(_req, res) {
  res.status(404).json({
    message: "This endpoint does not exist.",
    code: "NOT_FOUND",
  });
}
