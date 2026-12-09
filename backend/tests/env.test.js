import { describe, expect, it } from "vitest";

import { EnvironmentError, loadEnv } from "../src/config/env.js";

const secret = "a".repeat(40);
const database = {
  DB_HOST: "127.0.0.1",
  DB_PORT: "3307",
  DB_USER: "root",
  DB_PASSWORD: "secret",
  DB_NAME: "onus",
};

describe("loadEnv", () => {
  it("accepts a test environment without a database or secret", () => {
    const config = loadEnv({ NODE_ENV: "test" });
    expect(config.port).toBe(4000);
    expect(config.dbHost).toBeNull();
    expect(config.dbPort).toBe(3306);
    expect(config.dbPoolSize).toBe(10);
    expect(config.corsOrigins).toEqual(["http://localhost:3000"]);
    expect(config.maxPdfBytes).toBe(20 * 1024 * 1024);
  });

  it("parses the MySQL settings outside tests", () => {
    const config = loadEnv({ NODE_ENV: "development", SESSION_SECRET: secret, ...database });
    expect(config.dbHost).toBe("127.0.0.1");
    expect(config.dbPort).toBe(3307);
    expect(config.dbName).toBe("onus");
    expect(config.dbSsl).toBe(false);
    expect(config.dbSslVerify).toBe(true);
  });

  it("requires the database settings outside tests", () => {
    expect(() => loadEnv({ NODE_ENV: "production", SESSION_SECRET: secret })).toThrow(
      /DB_HOST is required outside tests/,
    );
  });

  it("requires a long SESSION_SECRET outside tests", () => {
    const error = (() => {
      try {
        loadEnv({ NODE_ENV: "development", ...database });
        return null;
      } catch (caught) {
        return caught;
      }
    })();
    expect(error).toBeInstanceOf(EnvironmentError);
    expect(String(error)).toMatch(/SESSION_SECRET is required and must be at least 32 characters/);
  });

  it("reads TLS options as booleans", () => {
    const config = loadEnv({
      NODE_ENV: "production",
      SESSION_SECRET: secret,
      ...database,
      DB_SSL: "true",
      DB_SSL_VERIFY: "false",
    });
    expect(config.dbSsl).toBe(true);
    expect(config.dbSslVerify).toBe(false);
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
      expect(message).toMatch(/DB_HOST/);
      expect(message).toMatch(/SESSION_SECRET/);
      expect(message).toMatch(/CORS_ORIGINS/);
    }
  });
});
