import cors, { type CorsOptions } from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Logger } from "pino";

import type { AppConfig } from "./config/env.js";
import { createErrorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";
import { requestId } from "./middleware/request-id.js";
import { healthRouter } from "./routes/health.js";

export interface AppDependencies {
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly checkDatabase: () => Promise<void>;
}

function corsOptions(config: AppConfig): CorsOptions {
  return {
    credentials: true,
    origin(origin, callback) {
      // Same-origin and non-browser callers send no Origin header.
      if (!origin) {
        callback(null, true);
        return;
      }
      callback(null, config.corsOrigins.includes(origin));
    },
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-CSRF-Token", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id"],
    maxAge: 600,
  };
}

/**
 * Build the Express application without listening, so Supertest can exercise it directly.
 */
export function createApp({ config, logger, checkDatabase }: AppDependencies): Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.set("env", config.isProduction ? "production" : "development");

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as unknown as { id?: string }).id ?? "unknown",
      // Health probes are frequent and carry no personal data. Keep them out of the log.
      autoLogging: { ignore: (req) => req.url === "/healthz" || req.url === "/readyz" },
      // Log only what an incident needs. Never dump cookies, authorization or CSRF headers.
      serializers: {
        req(request) {
          const value = request as unknown as {
            id?: string;
            method?: string;
            url?: string;
            remoteAddress?: string;
          };
          return {
            id: value.id ?? null,
            method: value.method ?? null,
            url: value.url ?? null,
            remoteAddress: value.remoteAddress ?? null,
          };
        },
        res(response) {
          const value = response as unknown as { statusCode?: number };
          return { statusCode: value.statusCode ?? null };
        },
      },
    }),
  );
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: "same-site" },
      referrerPolicy: { policy: "no-referrer" },
    }),
  );
  app.use(cors(corsOptions(config)));
  app.use(express.json({ limit: "256kb" }));
  app.use(express.urlencoded({ extended: false, limit: "256kb" }));

  app.use(healthRouter({ config, checkDatabase }));

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
