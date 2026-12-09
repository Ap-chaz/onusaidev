import { describe, expect, it } from "vitest";

import { EnvironmentError, loadEnv } from "../src/config/env.js";

const secret = "a".repeat(40);

describe("loadEnv", () => {
  it("accepts a test environment without a database or secret", () => {
    const config = loadEnv({ NODE_ENV: "test" });
    expect(config.port).toBe(4000);
    expect(config.databaseUrl).toBeNull();
    expect(config.corsOrigins).toEqual(["http://localhost:3000"]);
    expect(config.maxPdfBytes).toBe(20 * 1024 * 1024);
  });

  it("requires DATABASE_URL outside tests", () => {
    expect(() => loadEnv({ NODE_ENV: "production", SESSION_SECRET: secret })).toThrow(
      /DATABASE_URL is required outside tests/,
    );
  });

  it("requires a long SESSION_SECRET outside tests", () => {
    const error = (() => {
      try {
        loadEnv({ NODE_ENV: "development", DATABASE_URL: "mysql://u:p@h:3306/db" });
        return null;
      } catch (caught) {
        return caught;
      }
    })();
    expect(error).toBeInstanceOf(EnvironmentError);
    expect(String(error)).toMatch(/SESSION_SECRET is required and must be at least 32 characters/);
  });

  it("rejects a non-MySQL database URL", () => {
    expect(() =>
      loadEnv({
        NODE_ENV: "production",
        SESSION_SECRET: secret,
        DATABASE_URL: "postgres://u:p@h:5432/db",
      }),
    ).toThrow(/must be a mysql:\/\/ connection string/);
  });

  it("splits CORS origins and strips trailing slashes", () => {
    const config = loadEnv({
      NODE_ENV: "test",
      CORS_ORIGINS: "https://app.onus.test/, https://staging.onus.test",
      APP_ORIGIN: "https://app.onus.test/",
    });
    expect(config.corsOrigins).toEqual(["https://app.onus.test", "https://staging.onus.test"]);
    expect(config.appOrigin).toBe("https://app.onus.test");
  });

  it("rejects a CORS origin that includes a path", () => {
    expect(() => loadEnv({ NODE_ENV: "test", CORS_ORIGINS: "https://app.onus.test/app" })).toThrow(
      /must be an origin/,
    );
  });

  it("rejects a non-numeric port and a non-positive file limit", () => {
    expect(() => loadEnv({ NODE_ENV: "test", PORT: "eighty" })).toThrow(EnvironmentError);
    expect(() => loadEnv({ NODE_ENV: "test", MAX_PDF_BYTES: "10" })).toThrow(EnvironmentError);
  });

  it("reports every problem at once", () => {
    try {
      loadEnv({ NODE_ENV: "production", CORS_ORIGINS: "not-an-origin" });
      expect.unreachable("loadEnv should have thrown");
    } catch (error) {
      const message = String(error);
      expect(message).toMatch(/DATABASE_URL/);
      expect(message).toMatch(/SESSION_SECRET/);
      expect(message).toMatch(/CORS_ORIGINS/);
    }
  });
});
