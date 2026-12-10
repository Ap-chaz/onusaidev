const DB_TIMEOUT_MS = 3_000;

/**
 * @param {Promise<unknown>} work
 * @param {number} ms
 */
function withTimeout(work, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Health check timed out.")), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error("Health check failed."));
      },
    );
  });
}

/**
 * @param {{ config: import("../config/env.js").AppConfig, checkDatabase: () => Promise<void> }} deps
 */
export function createHealthController({ config, checkDatabase }) {
  return {
    /** @type {import("express").RequestHandler} */
    healthz(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({
        status: "ok",
        service: "onus-backend",
        version: config.version,
        commit: config.commit,
        uptimeSeconds: Math.round(process.uptime()),
      });
    },

    /** @type {import("express").RequestHandler} */
    async readyz(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      const startedAt = Date.now();
      try {
        await withTimeout(checkDatabase(), DB_TIMEOUT_MS);
        res.status(200).json({
          status: "ready",
          checks: { database: "up" },
          latencyMs: Date.now() - startedAt,
        });
      } catch {
        // Never expose the driver message here: it can contain host and credential hints.
        res.status(503).json({
          status: "not_ready",
          checks: { database: "down" },
        });
      }
    },

    /** @type {import("express").RequestHandler} */
    version(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({
        name: "onus-backend",
        version: config.version,
        commit: config.commit,
        environment: config.nodeEnv,
      });
    },
  };
}
