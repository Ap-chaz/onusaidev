import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

function buildApp(checkDatabase) {
  return createApp({
    config: testConfig(),
    logger: silentLogger(),
    checkDatabase,
    repos: createFakeRepos(),
  });
}

describe("health endpoints", () => {
  it("reports liveness without touching the database", async () => {
    const checkDatabase = vi.fn(async () => undefined);
    const response = await request(buildApp(checkDatabase)).get("/healthz");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "ok", service: "onus-backend", version: "test" });
    expect(response.body.uptimeSeconds).toBeTypeOf("number");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["x-request-id"]).toBeTruthy();
    expect(checkDatabase).not.toHaveBeenCalled();
  });

  it("reports ready when the database answers", async () => {
    const response = await request(buildApp(async () => undefined)).get("/readyz");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "ready", checks: { database: "up" } });
  });

  it("reports 503 and hides the driver error when the database fails", async () => {
    const response = await request(
      buildApp(async () => {
        throw new Error("Access denied for user 'root'@'10.0.0.1'");
      }),
    ).get("/readyz");

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ status: "not_ready", checks: { database: "down" } });
    expect(response.text).not.toMatch(/Access denied|root|10\.0\.0\.1/);
  });

  it("serves version metadata", async () => {
    const response = await request(buildApp(async () => undefined)).get("/api/version");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ name: "onus-backend", environment: "test" });
  });
});
