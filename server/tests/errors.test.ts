import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { AppError, badRequest } from "../src/lib/app-error.js";
import { createErrorHandler } from "../src/middleware/error-handler.js";
import { silentLogger } from "./helpers/config.js";

function buildApp() {
  const app = express();
  app.use(express.json());

  app.get("/bad-request", () => {
    throw badRequest("Enter a document title.");
  });
  app.get("/forbidden", () => {
    throw new AppError(403, "FORBIDDEN", "This screen is for administrators only.");
  });
  app.get("/zod", () => {
    const body = z
      .object({ title: z.string().min(3), access: z.enum(["free", "premium"]) })
      .parse({ title: "ab", access: "gold" });
    return body;
  });
  app.get("/boom", () => {
    throw new Error("connection string mysql://root:hunter2@db:3306/onus");
  });

  app.use(createErrorHandler(silentLogger()));
  return app;
}

describe("error handler", () => {
  it("returns an AppError message and code", async () => {
    const response = await request(buildApp()).get("/bad-request");

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: "Enter a document title.", code: "BAD_REQUEST" });
  });

  it("keeps the status of a 403", async () => {
    const response = await request(buildApp()).get("/forbidden");

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("FORBIDDEN");
  });

  it("turns a Zod error into 400 with field messages", async () => {
    const response = await request(buildApp()).get("/zod");

    expect(response.status).toBe(400);
    expect(response.body.code).toBe("VALIDATION_ERROR");
    expect(response.body.fields.title).toBeInstanceOf(Array);
    expect(response.body.fields.title[0]).toMatch(/3 characters/);
    expect(response.body.fields.access).toBeInstanceOf(Array);
  });

  it("hides an unexpected error and its details", async () => {
    const response = await request(buildApp()).get("/boom");

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      message: "The service could not complete your request. Please try again.",
      code: "INTERNAL_ERROR",
    });
    expect(response.text).not.toMatch(/hunter2|mysql|connection string/i);
    expect(response.text).not.toMatch(/at .*\.ts:/);
  });
});
