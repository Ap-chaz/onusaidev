import { describe, expect, it, vi } from "vitest";
import pino from "pino";

import { loadEnv } from "../src/config/env.js";
import { createMailer, renderOnusEmail } from "../src/integrations/mail.js";

const silentLogger = pino({ level: "silent" });

describe("createMailer & Brevo integration", () => {
  it("logs email in development when MAIL_PROVIDER=log", async () => {
    const config = loadEnv({ NODE_ENV: "test", MAIL_PROVIDER: "log" });
    const mailer = createMailer({ config, logger: silentLogger });
    const res = await mailer.send({
      to: "student@jkuat.ac.ke",
      subject: "Verify your Onus AI email",
      text: "Verify link",
    });
    expect(res).toEqual({ delivered: true, provider: "log" });
  });

  it("refuses to send in production when MAIL_PROVIDER=log", async () => {
    const config = { ...loadEnv({ NODE_ENV: "test" }), isProduction: true, mailProvider: "log" };
    const mailer = createMailer({ config, logger: silentLogger });
    await expect(
      mailer.send({ to: "a@b.com", subject: "Hi", text: "Hello" }),
    ).rejects.toMatchObject({ statusCode: 503, code: "MAIL_NOT_CONFIGURED" });
  });

  it("sends transactional email via Brevo v3 API when MAIL_PROVIDER=brevo", async () => {
    const config = loadEnv({
      NODE_ENV: "test",
      MAIL_PROVIDER: "brevo",
      BREVO_API_KEY: "xkeysib-test-key",
      MAIL_FROM_EMAIL: "onusai.dev@gmail.com",
      MAIL_FROM_NAME: "Onus AI",
    });

    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 201,
      json: async () => ({ messageId: "<msg-123@brevo>" }),
    }));

    const mailer = createMailer({ config, logger: silentLogger, fetchImpl });
    const res = await mailer.send({
      to: "student@jkuat.ac.ke",
      subject: "Reset your Onus AI password",
      text: "Open https://onus.ke/reset-password?token=abc",
    });

    expect(res).toEqual({
      delivered: true,
      provider: "brevo",
      messageId: "<msg-123@brevo>",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init.method).toBe("POST");
    expect(init.headers["api-key"]).toBe("xkeysib-test-key");
    expect(JSON.parse(init.body)).toEqual({
      sender: { name: "Onus AI", email: "onusai.dev@gmail.com" },
      to: [{ email: "student@jkuat.ac.ke" }],
      subject: "Reset your Onus AI password",
      textContent: "Open https://onus.ke/reset-password?token=abc",
    });
  });

  it("throws 502 MAIL_DELIVERY_FAILED when Brevo returns non-OK status", async () => {
    const config = loadEnv({
      NODE_ENV: "test",
      MAIL_PROVIDER: "brevo",
      BREVO_API_KEY: "xkeysib-bad-key",
      MAIL_FROM_EMAIL: "onusai.dev@gmail.com",
    });

    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 401,
      text: async () => '{"message":"Key not found"}',
    }));

    const mailer = createMailer({ config, logger: silentLogger, fetchImpl });
    await expect(
      mailer.send({ to: "a@b.com", subject: "Hi", text: "Hello" }),
    ).rejects.toMatchObject({ statusCode: 502, code: "MAIL_DELIVERY_FAILED" });
  });

  it("requires BREVO_API_KEY and MAIL_FROM_EMAIL outside tests when MAIL_PROVIDER=brevo", () => {
    expect(() =>
      loadEnv({
        NODE_ENV: "production",
        DB_HOST: "db",
        DB_USER: "u",
        DB_PASSWORD: "p",
        DB_NAME: "onus",
        SESSION_SECRET: "a".repeat(32),
        MAIL_PROVIDER: "brevo",
      }),
    ).toThrow(/BREVO_API_KEY is required/);
  });

  it("renders branded Onus AI HTML and plain-text email with escaped content", () => {
    const { html, text } = renderOnusEmail({
      eyebrow: "ACCOUNT VERIFICATION",
      title: "Verify your Onus AI email",
      intro: "Use the code below to verify <student@jkuat.ac.ke>.",
      code: "482913",
      note: "Expires in 15 minutes.",
    });
    expect(html).toContain("onus");
    expect(html).toContain("482913");
    expect(html).toContain("&lt;student@jkuat.ac.ke&gt;");
    expect(text).toContain("482913");
    expect(text).toContain("Onus AI");
  });
});
