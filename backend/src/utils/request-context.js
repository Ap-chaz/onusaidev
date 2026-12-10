/**
 * Extract audit-safe request metadata for service calls.
 *
 * @param {import("express").Request} req
 * @returns {{ ip: string | null, userAgent: string | null, requestId: string | null }}
 */
export function requestContext(req) {
  return {
    ip: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
    requestId: typeof req.id === "string" ? req.id : null,
  };
}
