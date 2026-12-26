import { Router } from "express";

import { createAdminLibraryController } from "../controllers/admin-library.controller.js";
import { cleanupUploadedFile } from "../middleware/upload.js";
import { validate } from "../middleware/validate.js";
import {
  adminMaterialsQuery,
  createMaterialSchema,
  grantEntitlementSchema,
  institutionSchema,
  materialIdParam,
  paginationQuery,
  programmeSchema,
  rejectMaterialSchema,
  semesterSchema,
  unitSchema,
  updateMaterialSchema,
  yearSchema,
} from "../validators/admin-library.validator.js";

/**
 * Clean up a staged file if body validation rejects a multipart upload.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
function cleanupOnValidationError(validator) {
  return (req, res, next) => {
    validator(req, res, (error) => {
      if (error && req.file?.path) {
        void cleanupUploadedFile(req.file.path).finally(() => next(error));
        return;
      }
      next(error);
    });
  };
}

/**
 * Admin library management: academic structure, PDF uploads, materials, and entitlements.
 * Requires an admin session that passed the second factor.
 *
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   academicService: ReturnType<typeof import("../services/academic.service.js").createAcademicService>,
 *   materialService: ReturnType<typeof import("../services/material.service.js").createMaterialService>,
 *   uploadPdf: import("express").RequestHandler
 * }} deps
 */
export function adminLibraryRouter({ auth, academicService, materialService, uploadPdf }) {
  const router = Router();
  const controller = createAdminLibraryController({ academicService, materialService });

  router.use(auth.requireAuth, auth.requireRole("ADMIN"), auth.requireMfaVerified);

  router.post(
    "/institutions",
    validate({ body: institutionSchema }),
    controller.createInstitution,
  );
  router.post("/programmes", validate({ body: programmeSchema }), controller.createProgramme);
  router.post("/years", validate({ body: yearSchema }), controller.createYear);
  router.post("/semesters", validate({ body: semesterSchema }), controller.createSemester);
  router.post("/units", validate({ body: unitSchema }), controller.createUnit);

  router.get("/overview", controller.getOverview);
  router.get("/materials", validate({ query: adminMaterialsQuery }), controller.listMaterials);
  router.post(
    "/materials",
    uploadPdf,
    cleanupOnValidationError(validate({ body: createMaterialSchema })),
    controller.uploadMaterial,
  );
  router.patch(
    "/materials/:id",
    validate({ params: materialIdParam, body: updateMaterialSchema }),
    controller.updateMaterial,
  );
  router.put(
    "/materials/:id/file",
    validate({ params: materialIdParam }),
    uploadPdf,
    controller.replaceMaterialFile,
  );
  router.post(
    "/materials/:id/publish",
    validate({ params: materialIdParam }),
    controller.publishMaterial,
  );
  router.post(
    "/materials/:id/approve",
    validate({ params: materialIdParam }),
    controller.approveMaterial,
  );
  router.post(
    "/materials/:id/retry-index",
    validate({ params: materialIdParam }),
    controller.retryIndexing,
  );
  router.post(
    "/materials/:id/reject",
    validate({ params: materialIdParam, body: rejectMaterialSchema }),
    controller.rejectMaterial,
  );
  router.post(
    "/materials/:id/unpublish",
    validate({ params: materialIdParam }),
    controller.unpublishMaterial,
  );
  router.post(
    "/materials/:id/archive",
    validate({ params: materialIdParam }),
    controller.archiveMaterial,
  );
  router.delete(
    "/materials/:id",
    validate({ params: materialIdParam }),
    controller.deleteMaterial,
  );

  router.get("/uploads", validate({ query: paginationQuery }), controller.listUploads);
  router.get("/access-events", validate({ query: paginationQuery }), controller.listAccessEvents);

  router.get("/entitlements", controller.listEntitlements);
  router.post(
    "/entitlements",
    validate({ body: grantEntitlementSchema }),
    controller.grantEntitlement,
  );
  router.post(
    "/entitlements/:id/revoke",
    validate({ params: materialIdParam }),
    controller.revokeEntitlement,
  );

  return router;
}
