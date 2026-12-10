import { Router } from "express";

import { createLibraryController } from "../controllers/library.controller.js";
import { validate } from "../middleware/validate.js";
import {
  libraryIdParam,
  listMaterialsQuery,
  parentQuery,
  savedMaterialParam,
  signedTokenParam,
} from "../validators/library.validator.js";

/**
 * Student and lecturer library reads, saved items, entitlements, and authorised PDF access.
 *
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   academicService: ReturnType<typeof import("../services/academic.service.js").createAcademicService>,
 *   materialService: ReturnType<typeof import("../services/material.service.js").createMaterialService>
 * }} deps
 */
export function libraryRouter({ auth, academicService, materialService }) {
  const router = Router();
  const controller = createLibraryController({ academicService, materialService });

  router.use(auth.requireAuth);

  router.get("/institutions", controller.listInstitutions);
  router.get(
    "/programmes",
    validate({ query: parentQuery("institutionId") }),
    controller.listProgrammes,
  );
  router.get("/years", validate({ query: parentQuery("programmeId") }), controller.listYears);
  router.get("/semesters", validate({ query: parentQuery("yearId") }), controller.listSemesters);
  router.get("/units", validate({ query: parentQuery("semesterId") }), controller.listUnits);
  router.get("/units/:id", validate({ params: libraryIdParam }), controller.getUnit);

  router.get("/materials", validate({ query: listMaterialsQuery }), controller.listMaterials);
  router.get("/materials/:id", validate({ params: libraryIdParam }), controller.getMaterial);
  router.get(
    "/materials/:id/preview",
    validate({ params: libraryIdParam }),
    controller.previewMaterial,
  );
  router.get(
    "/materials/:id/download",
    validate({ params: libraryIdParam }),
    controller.downloadMaterial,
  );
  router.get(
    "/files/signed/:token",
    validate({ params: signedTokenParam }),
    controller.serveSignedLocalFile,
  );
  router.get(
    "/files/signed/:token/:filename",
    validate({ params: signedTokenParam }),
    controller.serveSignedLocalFile,
  );

  router.get("/saved", controller.listSaved);
  router.put(
    "/saved/:materialId",
    validate({ params: savedMaterialParam }),
    controller.saveMaterial,
  );
  router.delete(
    "/saved/:materialId",
    validate({ params: savedMaterialParam }),
    controller.removeSaved,
  );

  router.get("/entitlements", controller.getEntitlements);

  return router;
}
