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
 * Design tokens mirrored from the Onus AI website (src/styles.css, oklch → sRGB).
 * Email clients do not support oklch or CSS variables, so values are inlined as hex.
 */
const BRAND = {
  paper: "#faf8f5", // --background
  card: "#ffffff", // --landing-card
  ink: "#281a03", // --landing-ink
  muted: "#7c7364", // --landing-muted
  hairline: "#e6e3de", // soft edge derived from --border
  tint: "#f2f0ed", // --muted
  forest: "#23291b", // --forest (nav on scroll)
  teal: "#03696f", // --accent
  black: "#000000", // --terminal (footer)
  serif: "Newsreader, 'Iowan Old Style', Georgia, 'Times New Roman', serif",
  sans: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace",
};

const EMAIL_SITE_URL = "https://onusai.co.ke";
const EMAIL_LOGO_URL = `${EMAIL_SITE_URL}/email-logo.png`;
const SUPPORT_EMAIL = "onusai.dev@gmail.com";

/**
 * Render an Onus AI branded HTML email alongside a plain-text fallback.
 * The layout mirrors the marketing site: warm paper canvas, serif light headings,
 * monospace eyebrow, pill call-to-action and a black footer.
 *
 * @param {{
 *   eyebrow: string,
 *   title: string,
 *   intro: string,
 *   code?: string,
 *   ctaLabel?: string,
 *   ctaUrl?: string,
 *   note?: string,
 *   preheader?: string,
 * }} opts
 * @returns {{ html: string, text: string }}
 */
export function renderOnusEmail(opts) {
  const eyebrow = escapeHtml(opts.eyebrow);
  const title = escapeHtml(opts.title);
  const intro = escapeHtml(opts.intro);
  const preheader = escapeHtml(opts.preheader ?? opts.intro);
  const note = opts.note ? escapeHtml(opts.note) : "";
  const { paper, card, ink, muted, hairline, tint, forest, teal, black, serif, sans, mono } = BRAND;

  const codeBlock = opts.code
    ? `<tr>
            <td style="padding:28px 0 0;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${tint};border:1px solid ${hairline};border-radius:12px;">
                <tr>
                  <td align="center" style="padding:26px 16px;">
                    <div style="font-family:${mono};font-size:11px;line-height:1;letter-spacing:0.14em;text-transform:uppercase;color:${muted};">Verification code</div>
                    <div style="padding-top:14px;font-family:${mono};font-size:36px;line-height:1;font-weight:500;letter-spacing:0.32em;padding-left:0.32em;color:${ink};">${escapeHtml(opts.code)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
    : "";

  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `<tr>
            <td style="padding:30px 0 0;">
              <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;padding:15px 28px;border-radius:40px;background:${forest};border:1px solid ${forest};font-family:${sans};font-size:14px;line-height:1;font-weight:500;letter-spacing:-0.01em;color:${paper};text-decoration:none;">${escapeHtml(opts.ctaLabel)}&nbsp;&nbsp;&#8599;</a>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 0 0;font-family:${sans};font-size:12px;line-height:1.6;color:${muted};word-break:break-all;">
              Button not working? Paste this link into your browser:<br />
              <a href="${escapeHtml(opts.ctaUrl)}" style="color:${teal};text-decoration:underline;">${escapeHtml(opts.ctaUrl)}</a>
            </td>
          </tr>`
      : "";

  const noteBlock = note
    ? `<tr>
            <td style="padding:28px 0 0;">
              <div style="border-top:1px solid ${hairline};padding-top:20px;font-family:${sans};font-size:13px;line-height:1.65;color:${muted};">${note}</div>
            </td>
          </tr>`
    : "";

  const html = `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <meta name="supported-color-schemes" content="light" />
    <title>${title}</title>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500&family=Newsreader:wght@300;400&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
    <style>
      @media only screen and (max-width: 600px) {
        .onus-pad { padding-left: 24px !important; padding-right: 24px !important; }
        .onus-title { font-size: 28px !important; }
        .onus-code { font-size: 30px !important; letter-spacing: 0.22em !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:${paper};-webkit-text-size-adjust:100%;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${paper};">${preheader}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${paper};">
      <tr>
        <td align="center" style="padding:40px 16px 48px;">
          <table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:560px;">
            <tr>
              <td class="onus-pad" style="padding:0 4px 24px;">
                <a href="${EMAIL_SITE_URL}" style="text-decoration:none;color:${forest};">
                  <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                    <tr>
                      <td style="padding-right:10px;vertical-align:middle;"><img src="${EMAIL_LOGO_URL}" width="28" height="28" alt="" style="display:block;border:0;outline:none;" /></td>
                      <td style="vertical-align:middle;font-family:${sans};font-size:24px;line-height:28px;letter-spacing:-0.04em;color:${forest};">Onus AI</td>
                    </tr>
                  </table>
                </a>
              </td>
            </tr>
            <tr>
              <td style="background:${card};border:1px solid ${hairline};border-radius:14px;overflow:hidden;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td class="onus-pad" style="padding:44px 44px 48px;">
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                        <tr>
                          <td style="font-family:${mono};font-size:12px;line-height:1;letter-spacing:0.04em;text-transform:uppercase;color:${muted};">${eyebrow}</td>
                        </tr>
                        <tr>
                          <td class="onus-title" style="padding:16px 0 0;font-family:${serif};font-size:34px;line-height:1.1;font-weight:300;letter-spacing:-0.025em;color:${ink};">${title}</td>
                        </tr>
                        <tr>
                          <td style="padding:18px 0 0;font-family:${sans};font-size:15px;line-height:1.65;letter-spacing:-0.01em;color:${ink};">${intro}</td>
                        </tr>
                        ${codeBlock}
                        ${ctaBlock}
                        ${noteBlock}
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td class="onus-pad" style="background:${black};padding:28px 44px 30px;">
                      <div style="font-family:${sans};font-size:18px;line-height:1;letter-spacing:-0.04em;color:${paper};">Onus AI</div>
                      <div style="padding-top:10px;font-family:${mono};font-size:11px;line-height:1.7;color:#9b968c;">Kenyan law study tutor &middot; Verified corpus</div>
                      <div style="padding-top:18px;font-family:${sans};font-size:12px;line-height:1.7;color:#9b968c;">
                        Study aid for Kenyan law students &mdash; not legal advice.<br />
                        <a href="mailto:${SUPPORT_EMAIL}" style="color:${paper};text-decoration:none;">${SUPPORT_EMAIL}</a> &nbsp;&middot;&nbsp; +254 714 637 437
                      </div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="center" class="onus-pad" style="padding:24px 16px 0;font-family:${sans};font-size:11px;line-height:1.6;color:${muted};">
                You received this email because of activity on your Onus AI account.
              </td>
            </tr>
          </table>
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
