import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";

import { createAiProvider } from "./integrations/ai-provider.js";
import { createEmbeddingsClient } from "./integrations/embeddings.js";
import { createMalwareScanner } from "./integrations/scanner.js";
import { createStorageClient } from "./integrations/storage.js";
import { createAuthMiddleware } from "./middleware/auth.js";
import { createCreditsMiddleware } from "./middleware/credits.js";
import { csrfProtection } from "./middleware/csrf.js";
import { createErrorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";
import { requestId } from "./middleware/request-id.js";
import { createPdfUploadMiddleware } from "./middleware/upload.js";
import { adminLibraryRouter } from "./routes/admin-library.js";
import { adminRouter } from "./routes/admin.js";
import { aiRouter } from "./routes/ai.js";
import { authRouter } from "./routes/auth.js";
import { billingRouter } from "./routes/billing.js";
import { healthRouter } from "./routes/health.js";
import { connectRouter } from "./routes/connect.js";
import { lecturerRouter } from "./routes/lecturer.js";
import { libraryRouter } from "./routes/library.js";
import { meRouter } from "./routes/me.js";
import { studyRouter } from "./routes/study.js";
import { createAcademicService } from "./services/academic.service.js";
import { createAdminConsoleService } from "./services/admin-console.service.js";
import { createAiService } from "./services/ai.service.js";
import { createAuthService } from "./services/auth.service.js";
import { createBillingService } from "./services/billing.service.js";
import { createConnectService } from "./services/connect.service.js";
import { createLecturerService } from "./services/lecturer.service.js";
import { createMaterialService } from "./services/material.service.js";
import { createRetrievalService } from "./services/retrieval.service.js";
import { createGradingService } from "./services/grading.service.js";
import { createStudyService } from "./services/study.service.js";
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
 *   mailer?: { send: (message: { to: string, subject: string, text: string }) => Promise<unknown> },
 *   storage?: ReturnType<typeof import("./integrations/storage.js").createStorageClient>,
 *   scanner?: ReturnType<typeof import("./integrations/scanner.js").createMalwareScanner>
 * }} deps
 * @returns {import("express").Express}
 */
export function createApp({ config, logger, checkDatabase, repos, mailer, storage, scanner }) {
  const app = express();
  const mail = mailer ?? {
    send: async () => ({ delivered: false }),
  };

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
  const credits = createCreditsMiddleware({ repos });
  app.use(auth.attachSession);

  const authService = createAuthService({ repos, config, mailer: mail, logger });
  const userService = createUserService({ repos, logger });
  const adminConsoleService = createAdminConsoleService({
    repos,
    config,
    mailer: mail,
    logger,
  });
  const academicService = createAcademicService({ repos, logger });
  const lecturerService = createLecturerService({ repos, logger });
  const aiProvider = createAiProvider({ config, logger, repos });
  const grader = createGradingService({ aiProvider, logger });
  let aiService = null;
  const studyService = createStudyService({ repos, grader, getAiService: () => aiService });
  const connectService = repos.connect
    ? createConnectService({ repos, studyService, logger })
    : null;
  const embeddings = createEmbeddingsClient({ config, logger });
  const retrieval = createRetrievalService({ repos, embeddings, logger });
  aiService = createAiService({ repos, aiProvider, logger, retrieval, grader });
  const billingService = createBillingService({
    billingRepo: repos.billing,
    aiRepo: repos.ai,
    adminConsoleRepo: repos.adminConsole,
    config,
    logger,
  });
  // server.js runs this on a timer.
  app.locals.reconcilePendingCheckouts = () => billingService.reconcilePendingCheckouts();
  const materialService = createMaterialService({
    repos,
    storage: storage ?? createStorageClient({ config, logger }),
    scanner: scanner ?? createMalwareScanner({ config, logger }),
    config,
    logger,
  });
  const uploadPdf = createPdfUploadMiddleware(config);

  app.use(healthRouter({ config, checkDatabase }));
  app.use("/api/auth", authRouter({ auth, service: authService, config }));
  app.use("/api/me", meRouter({ auth, service: userService }));
  app.use(
    "/api/admin",
    adminRouter({
      auth,
      service: userService,
      consoleService: adminConsoleService,
      aiService,
      connectService,
      studyService,
    }),
  );
  app.use("/api/library", libraryRouter({ auth, academicService, materialService, uploadPdf }));
  app.use(
    "/api/admin/library",
    adminLibraryRouter({ auth, academicService, materialService, uploadPdf }),
  );
  app.use("/api/lecturer", lecturerRouter({ auth, lecturerService }));
  app.use("/api/billing", billingRouter({ auth, service: billingService }));
  if (connectService) {
    app.use("/api/connect", connectRouter({ auth, connectService, credits }));
  }
  app.use("/api", studyRouter({ auth, studyService, credits }));
  app.use("/api", aiRouter({ auth, aiService, credits }));

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
