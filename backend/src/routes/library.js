import { Router } from "express";
import { z } from "zod";

import { validate } from "../middleware/validate.js";

const idParam = z.object({ id: z.string().trim().min(1).max(64) });

const parentQuery = (key) =>
  z.object({ [key]: z.string().trim().min(1).max(64) }).strict();

/**
 * Student and lecturer library reads. Every route needs a session; there is no anonymous
 * browsing. Content visibility rules are added with the materials endpoints.
 *
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   service: ReturnType<typeof import("../services/academic.service.js").createAcademicService>
 * }} deps
 */
export function libraryRouter({ auth, service }) {
  const router = Router();

  router.use(auth.requireAuth);

  router.get("/institutions", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ data: await service.listInstitutions() });
  });

  router.get(
    "/programmes",
    validate({ query: parentQuery("institutionId") }),
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await service.listProgrammes(req.validatedQuery.institutionId) });
    },
  );

  router.get("/years", validate({ query: parentQuery("programmeId") }), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ data: await service.listYears(req.validatedQuery.programmeId) });
  });

  router.get("/semesters", validate({ query: parentQuery("yearId") }), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ data: await service.listSemesters(req.validatedQuery.yearId) });
  });

  router.get("/units", validate({ query: parentQuery("semesterId") }), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ data: await service.listUnits(req.validatedQuery.semesterId) });
  });

  router.get("/units/:id", validate({ params: idParam }), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ data: await service.getUnit(req.params.id) });
  });

  return router;
}
