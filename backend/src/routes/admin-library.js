import { Router } from "express";
import { z } from "zod";

import { validate } from "../middleware/validate.js";

const slug = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lower-case letters, numbers and dashes.");

const id = z.string().trim().min(1).max(64);

const institutionSchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    slug,
    country: z.string().trim().min(2).max(60).optional(),
  })
  .strict();

const programmeSchema = z
  .object({
    institutionId: id,
    name: z.string().trim().min(2).max(160),
    slug,
    awardLevel: z.string().trim().min(2).max(40).optional(),
  })
  .strict();

const yearSchema = z
  .object({
    programmeId: id,
    yearNumber: z.coerce.number().int().min(1).max(8),
  })
  .strict();

const semesterSchema = z
  .object({
    yearId: id,
    semesterNumber: z.coerce.number().int().min(1).max(4),
  })
  .strict();

const unitSchema = z
  .object({
    semesterId: id,
    code: z.string().trim().min(2).max(40),
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(500).optional(),
  })
  .strict();

/**
 * Admin library management: academic structure today, materials later.
 * Requires an admin session that passed the second factor.
 *
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   service: ReturnType<typeof import("../services/academic.service.js").createAcademicService>
 * }} deps
 */
export function adminLibraryRouter({ auth, service }) {
  const router = Router();

  router.use(auth.requireAuth, auth.requireRole("ADMIN"), auth.requireMfaVerified);

  const context = (req) => ({
    actor: req.user,
    ip: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
    requestId: typeof req.id === "string" ? req.id : null,
  });

  router.post("/institutions", validate({ body: institutionSchema }), async (req, res) => {
    res.status(201).json({ data: await service.createInstitution(req.body, context(req)) });
  });

  router.post("/programmes", validate({ body: programmeSchema }), async (req, res) => {
    res.status(201).json({ data: await service.createProgramme(req.body, context(req)) });
  });

  router.post("/years", validate({ body: yearSchema }), async (req, res) => {
    res.status(201).json({ data: await service.createYear(req.body, context(req)) });
  });

  router.post("/semesters", validate({ body: semesterSchema }), async (req, res) => {
    res.status(201).json({ data: await service.createSemester(req.body, context(req)) });
  });

  router.post("/units", validate({ body: unitSchema }), async (req, res) => {
    res.status(201).json({ data: await service.createUnit(req.body, context(req)) });
  });

  return router;
}
