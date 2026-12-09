import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import { silentLogger, testConfig } from "./helpers/config.js";
import { createFakeRepos } from "./helpers/fake-repos.js";

const config = testConfig({ corsOrigins: ["http://localhost:3000"] });

function buildApp() {
  return createApp({
    config,
    logger: silentLogger(),
    checkDatabase: async () => undefined,
    repos: createFakeRepos(),
  });
}

describe("CSRF protection", () => {
  it("issues a readable CSRF cookie from GET /api/auth/csrf", async () => {
    const response = await request(buildApp()).get("/api/auth/csrf");

    expect(response.status).toBe(200);
    expect(response.body.csrfToken).toBeTypeOf("string");
    const cookie = response.headers["set-cookie"].find((line) => line.startsWith("onus.csrf="));
    expect(cookie).toBeTruthy();
    expect(cookie).not.toMatch(/HttpOnly/i);
  });

  it("rejects an unsafe request with no token", async () => {
    const response = await request(buildApp())
      .post("/api/auth/login")
      .send({ email: "student@onus.test", password: "some-long-password" });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("CSRF_FAILED");
  });

  it("rejects a header token that does not match the cookie", async () => {
    const agent = request.agent(buildApp());
    await agent.get("/api/auth/csrf");

    const response = await agent
      .post("/api/auth/login")
      .set("X-CSRF-Token", "not-the-cookie-value")
      .send({ email: "student@onus.test", password: "some-long-password" });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("CSRF_FAILED");
  });

  it("rejects a foreign Origin even with a matching token", async () => {
    const agent = request.agent(buildApp());
    const issued = await agent.get("/api/auth/csrf");

    const response = await agent
      .post("/api/auth/login")
      .set("Origin", "https://evil.example")
      .set("X-CSRF-Token", issued.body.csrfToken)
      .send({ email: "student@onus.test", password: "some-long-password" });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("CSRF_FAILED");
  });
});
