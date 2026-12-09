import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";

import { createAuthMiddleware } from "./middleware/auth.js";
import { csrfProtection } from "./middleware/csrf.js";
import { createErrorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";
import { requestId } from "./middleware/request-id.js";
import { adminLibraryRouter } from "./routes/admin-library.js";
import { adminRouter } from "./routes/admin.js";
import { authRouter } from "./routes/auth.js";
import { healthRouter } from "./routes/health.js";
import { libraryRouter } from "./routes/library.js";
import { meRouter } from "./routes/me.js";
import { createAcademicService } from "./services/academic.service.js";
import { createAuthService } from "./services/auth.service.js";
import { createUserService } from "./services/user.service.js";

/**
 * @param {import("./config/env.js").AppConfig} config
 * @returns {import("cors").CorsOptions}
 */
function corsOptions(config) {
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
 *
 * @param {{
 *   config: import("./config/env.js").AppConfig,
 *   logger: import("pino").Logger,
 *   checkDatabase: () => Promise<void>,
 *   repos: ReturnType<typeof import("./repositories/index.js").createRepositories>,
 *   mailer?: { send: (message: { to: string, subject: string, text: string }) => Promise<unknown> }
 * }} deps
 * @returns {import("express").Express}
 */
export function createApp({ config, logger, checkDatabase, repos, mailer }) {
  const app = express();
  const mail =
    mailer ??
    ({
      send: async () => ({ delivered: false }),
    });

  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.set("env", config.isProduction ? "production" : "development");

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.id ?? "unknown",
      // Health probes are frequent and carry no personal data. Keep them out of the log.
      autoLogging: { ignore: (req) => req.url === "/healthz" || req.url === "/readyz" },
      // Log only what an incident needs. Never dump cookies, authorization or CSRF headers.
      serializers: {
        req(request) {
          return {
            id: request.id ?? null,
            method: request.method ?? null,
            url: request.url ?? null,
            remoteAddress: request.remoteAddress ?? null,
          };
        },
        res(response) {
          return { statusCode: response.statusCode ?? null };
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
  app.use(cookieParser());
  app.use(csrfProtection(config));

  const auth = createAuthMiddleware({ repos, config });
  app.use(auth.attachSession);

  const authService = createAuthService({ repos, config, mailer: mail, logger });
  const userService = createUserService({ repos, logger });
  const academicService = createAcademicService({ repos, logger });

  app.use(healthRouter({ config, checkDatabase }));
  app.use("/api/auth", authRouter({ auth, service: authService, config }));
  app.use("/api/me", meRouter({ auth, service: userService }));
  app.use("/api/admin", adminRouter({ auth, service: userService }));
  app.use("/api/library", libraryRouter({ auth, service: academicService }));
  app.use("/api/admin/library", adminLibraryRouter({ auth, service: academicService }));

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
