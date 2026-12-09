import { Router } from "express";

import type { AppConfig } from "../config/env.js";

const DB_TIMEOUT_MS = 3_000;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Health check timed out.")), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error("Health check failed."));
      },
    );
  });
}

export interface HealthDependencies {
  readonly config: AppConfig;
  /** Resolves when the database answers, rejects otherwise. Injected so tests need no database. */
  readonly checkDatabase: () => Promise<void>;
}

export function healthRouter({ config, checkDatabase }: HealthDependencies): Router {
  const router = Router();

  router.get("/healthz", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({
      status: "ok",
      service: "onus-backend",
      version: config.version,
      commit: config.commit,
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  router.get("/readyz", async (_req, res) => {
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
  });

  router.get("/api/version", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({
      name: "onus-backend",
      version: config.version,
      commit: config.commit,
      environment: config.nodeEnv,
    });
  });

  return router;
}
