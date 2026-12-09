import { newOpaqueToken } from "./tokens.js";

/**
 * @param {import("../config/env.js").AppConfig} config
 * @returns {import("express").CookieOptions}
 */
function baseOptions(config) {
  return {
    secure: config.secureCookies,
    sameSite: "lax",
    path: "/",
  };
}

/**
 * Session cookie: HttpOnly, so JavaScript never reads the token.
 *
 * @param {import("express").Response} res
 * @param {import("../config/env.js").AppConfig} config
 * @param {string} token
 */
export function setSessionCookie(res, config, token) {
  res.cookie(config.sessionCookieName, token, {
    ...baseOptions(config),
    httpOnly: true,
    maxAge: config.sessionAbsoluteDays * 24 * 60 * 60 * 1000,
  });
}

/**
 * @param {import("express").Response} res
 * @param {import("../config/env.js").AppConfig} config
 */
export function clearSessionCookie(res, config) {
  res.clearCookie(config.sessionCookieName, baseOptions(config));
}

/**
 * Double-submit CSRF cookie. JavaScript must read it to send the header, so it is not
 * HttpOnly; it carries no authority on its own.
 *
 * @param {import("express").Response} res
 * @param {import("../config/env.js").AppConfig} config
 * @returns {string}
 */
export function issueCsrfToken(res, config) {
  const token = newOpaqueToken();
  res.cookie(config.csrfCookieName, token, {
    ...baseOptions(config),
    httpOnly: false,
    maxAge: config.sessionAbsoluteDays * 24 * 60 * 60 * 1000,
  });
  return token;
}

/**
 * @param {import("express").Response} res
 * @param {import("../config/env.js").AppConfig} config
 */
export function clearCsrfCookie(res, config) {
  res.clearCookie(config.csrfCookieName, baseOptions(config));
}
