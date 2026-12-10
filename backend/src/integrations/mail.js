import { AppError } from "../utils/app-error.js";

/**
 * @param {string} value
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Render an Onus AI branded HTML email alongside a plain-text fallback.
 *
 * @param {{
 *   eyebrow: string,
 *   title: string,
 *   intro: string,
 *   code?: string,
 *   ctaLabel?: string,
 *   ctaUrl?: string,
 *   note?: string,
 * }} opts
 * @returns {{ html: string, text: string }}
 */
export function renderOnusEmail(opts) {
  const eyebrow = escapeHtml(opts.eyebrow);
  const title = escapeHtml(opts.title);
  const intro = escapeHtml(opts.intro);
  const note = opts.note ? escapeHtml(opts.note) : "";
  const codeBlock = opts.code
    ? `<div style="margin:24px 0;padding:18px 20px;border:1px solid #e4e2dc;border-radius:12px;background:#f8f7f3;text-align:center;">
        <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#111817;">${escapeHtml(opts.code)}</div>
      </div>`
    : "";
  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `<div style="margin:24px 0;">
          <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#111817;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;">${escapeHtml(opts.ctaLabel)}</a>
        </div>
        <p style="margin:0 0 12px;font-size:12px;line-height:1.5;color:#64748b;word-break:break-all;">
          If the button does not work, copy this link:<br />
          <a href="${escapeHtml(opts.ctaUrl)}" style="color:#0d5c53;">${escapeHtml(opts.ctaUrl)}</a>
        </p>`
      : "";

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px 12px;background:#f8f7f3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111817;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e4e2dc;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="padding:24px 28px 18px;border-bottom:1px solid #eceae4;">
          <div style="font-size:20px;font-weight:700;letter-spacing:-0.5px;color:#111817;">
            <span style="color:#0d5c53;">&#9878;</span> onus
          </div>
          <div style="margin-top:4px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;">
            Kenyan Law Study Tutor &middot; Verified Corpus
          </div>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          <div style="font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#0d5c53;margin-bottom:8px;">
            ${eyebrow}
          </div>
          <h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;font-weight:600;color:#111817;">
            ${title}
          </h1>
          <p style="margin:0;font-size:15px;line-height:1.6;color:#334155;">
            ${intro}
          </p>
          ${codeBlock}
          ${ctaBlock}
          ${note ? `<p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#64748b;">${note}</p>` : ""}
        </td>
      </tr>
      <tr>
        <td style="padding:18px 28px;background:#f8f7f3;border-top:1px solid #eceae4;font-size:12px;line-height:1.5;color:#64748b;">
          <div><strong>Onus AI</strong> &mdash; Study aid for Kenyan law students, not legal advice.</div>
          <div style="margin-top:4px;">Support: onusai.dev@gmail.com &middot; +254 714 637 437</div>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textParts = [
    `Onus AI — ${opts.title}`,
    "",
    opts.intro,
    opts.code ? `\nVerification code: ${opts.code}` : "",
    opts.ctaUrl ? `\n${opts.ctaLabel ?? "Open link"}: ${opts.ctaUrl}` : "",
    opts.note ? `\n${opts.note}` : "",
    "\n---\nOnus AI — Study aid for Kenyan law students, not legal advice.\nSupport: onusai.dev@gmail.com | +254 714 637 437",
  ].filter(Boolean);

  return { html, text: textParts.join("\n") };
}

/**
 * Mail adapter supporting Brevo transactional email API (`MAIL_PROVIDER=brevo`)
 * and development console logging (`MAIL_PROVIDER=log`).
 * Production refuses to claim an email was sent when no provider is configured.
 *
 * @param {{ config: import("../config/env.js").AppConfig, logger: import("pino").Logger, fetchImpl?: typeof fetch }} deps
 */
export function createMailer({ config, logger, fetchImpl = fetch }) {
  /**
   * @param {{ to: string, subject: string, text: string, html?: string }} message
   * @returns {Promise<{ delivered: boolean, provider: string, messageId?: string | null }>}
   */
  async function send(message) {
    if (config.mailProvider === "brevo") {
      if (!config.brevoApiKey || !config.mailFromEmail) {
        throw new AppError(
          503,
          "MAIL_NOT_CONFIGURED",
          "Email delivery is not configured. Please contact the administrator.",
        );
      }

      const payload = {
        sender: {
          name: config.mailFromName || "Onus AI",
          email: config.mailFromEmail,
        },
        to: [{ email: message.to }],
        subject: message.subject,
        textContent: message.text,
        ...(message.html ? { htmlContent: message.html } : {}),
      };

      const response = await fetchImpl(config.brevoApiUrl || "https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          "api-key": config.brevoApiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        logger.warn(
          { status: response.status, detail: detail.slice(0, 300), to: message.to },
          "Brevo email delivery failed",
        );
        throw new AppError(
          502,
          "MAIL_DELIVERY_FAILED",
          "Unable to send email right now. Please try again later.",
        );
      }

      const data = await response.json().catch(() => null);
      logger.info(
        { to: message.to, subject: message.subject, messageId: data?.messageId ?? null },
        "Transactional email sent via Brevo",
      );
      return { delivered: true, provider: "brevo", messageId: data?.messageId ?? null };
    }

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
    return { delivered: true, provider: "log" };
  }

  return { send };
}
