import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({ corsOrigins: ["https://app.onus.test"] });
const app = createApp({
  config,
  logger: silentLogger(),
  checkDatabase: async () => undefined,
  repos: createFakeRepos(),
});

describe("baseline security middleware", () => {
  it("sets helmet headers and hides the framework name", async () => {
    const response = await request(app).get("/healthz");

    expect(response.headers["x-powered-by"]).toBeUndefined();
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
  });

  it("allows the configured origin with credentials", async () => {
    const response = await request(app).get("/healthz").set("Origin", "https://app.onus.test");

    expect(response.headers["access-control-allow-origin"]).toBe("https://app.onus.test");
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
    expect(response.headers["vary"]).toMatch(/Origin/);
  });

  it("answers a preflight request for the configured origin", async () => {
    const response = await request(app)
      .options("/api/version")
      .set("Origin", "https://app.onus.test")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("https://app.onus.test");
    expect(response.headers["access-control-allow-headers"]).toMatch(/content-type/i);
  });

  it("does not grant a foreign origin", async () => {
    const response = await request(app).get("/healthz").set("Origin", "https://evil.example");

    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("echoes a safe request id and replaces an unsafe one", async () => {
    const accepted = await request(app).get("/healthz").set("X-Request-Id", "req-1234-abcd");
    expect(accepted.headers["x-request-id"]).toBe("req-1234-abcd");

    const rejected = await request(app).get("/healthz").set("X-Request-Id", "bad id!");
    expect(rejected.headers["x-request-id"]).not.toBe("bad id!");
    expect(rejected.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("rejects malformed JSON with a 400 and no parser detail", async () => {
    const response = await request(app)
      .post("/api/version")
      .set("Content-Type", "application/json")
      .send('{"broken": ');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "The request body is not valid JSON.",
      code: "INVALID_JSON",
    });
  });

  it("returns a consistent 404 body", async () => {
    const response = await request(app).get("/api/does-not-exist");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      message: "This endpoint does not exist.",
      code: "NOT_FOUND",
    });
  });
});
