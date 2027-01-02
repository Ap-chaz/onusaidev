import "dotenv/config";

import dns from "node:dns";
import { createServer } from "node:http";
import net from "node:net";

// Avoid Node Happy Eyeballs 250ms IPv6 timeouts on networks without IPv6 routing
dns.setDefaultResultOrder("ipv4first");
if (typeof net.setDefaultAutoSelectFamilyAttemptTimeout === "function") {
  net.setDefaultAutoSelectFamilyAttemptTimeout(2000);
}

import { createApp } from "./app.js";
import { checkDatabaseConnection, createPool } from "./config/database.js";
import { loadEnv } from "./config/env.js";
import { createMailer } from "./integrations/mail.js";
import { createMalwareScanner } from "./integrations/scanner.js";
import { createStorageClient } from "./integrations/storage.js";
import { createLogger } from "./utils/logger.js";
import { createRepositories } from "./repositories/index.js";

const SHUTDOWN_TIMEOUT_MS = 10_000;
const PAYMENT_RECONCILE_INTERVAL_MS = 2 * 60_000;

async function main() {
  const config = loadEnv();
  const logger = createLogger(config);

  const pool = createPool(config);
  const repos = createRepositories(pool);

  const app = createApp({
    config,
    logger,
    repos,
    mailer: createMailer({ config, logger }),
    storage: createStorageClient({ config, logger }),
    scanner: createMalwareScanner({ config, logger }),
    checkDatabase: () => checkDatabaseConnection(pool),
  });

  const server = createServer(app);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, "0.0.0.0", () => {
      server.off("error", reject);
      resolve();
    });
  });

  logger.info(
    { port: config.port, env: config.nodeEnv, version: config.version },
    "Onus backend listening",
  );

  if (config.intasendSecretKey && !config.intasendWebhookSecret) {
    logger.warn(
      "INTASEND_WEBHOOK_SECRET is not set: IntaSend webhooks are rejected and payments are only confirmed by status checks",
    );
  }

  // Backstop for missed webhooks. Skips a tick while the previous one is still running.
  let reconciling = false;
  const reconcileTimer = setInterval(async () => {
    if (reconciling) return;
    reconciling = true;
    try {
      await app.locals.reconcilePendingCheckouts();
    } catch (err) {
      logger.error({ err }, "Payment reconciliation run failed");
    } finally {
      reconciling = false;
    }
  }, PAYMENT_RECONCILE_INTERVAL_MS);
  reconcileTimer.unref();

  let shuttingDown = false;

  /**
   * @param {string} signal
   * @param {number} [exitCode]
   */
  async function shutdown(signal, exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Shutting down");
    clearInterval(reconcileTimer);

    const timer = setTimeout(() => {
      logger.warn("Forced exit after shutdown timeout");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    timer.unref();

    await closeServer(server);
    await pool.end().catch((error) => {
      logger.error({ err: error }, "Database pool close failed");
    });

    logger.info("Shutdown complete");
    process.exit(exitCode);
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "Unhandled promise rejection");
  });
  process.on("uncaughtException", (error) => {
    logger.fatal({ err: error }, "Uncaught exception");
    void shutdown("uncaughtException", 1);
  });
}

/**
 * @param {import("node:http").Server} server
 * @returns {Promise<void>}
 */
function closeServer(server) {
  return new Promise((resolve) => {
    server.close(() => resolve());
    // Keep-alive sockets would hold the close open until the timeout.
    server.closeIdleConnections();
  });
}

main().catch((error) => {
  // The logger may not exist yet when the environment is invalid.
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
