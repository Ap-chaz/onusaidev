import { AppError } from "../lib/app-error.js";

/**
 * Mail adapter. Phase 3 has no provider yet, so development prints the message to the log.
 * Production refuses to claim an email was sent when no provider is configured.
 *
 * @param {{ config: import("../config/env.js").AppConfig, logger: import("pino").Logger }} deps
 */
export function createMailer({ config, logger }) {
  /**
   * @param {{ to: string, subject: string, text: string }} message
   * @returns {Promise<{ delivered: boolean }>}
   */
  async function send(message) {
    if (config.isProduction) {
      throw new AppError(
        503,
        "MAIL_NOT_CONFIGURED",
        "Email delivery is not configured. Please contact the administrator.",
      );
    }
    logger.info(
      { to: message.to, subject: message.subject, preview: message.text },
      "Development email (not sent)",
    );
    return { delivered: true };
  }

  return { send };
}
