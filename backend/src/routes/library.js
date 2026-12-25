import { Router } from "express";

import { createLibraryController } from "../controllers/library.controller.js";
import { cleanupUploadedFile } from "../middleware/upload.js";
import { validate } from "../middleware/validate.js";
import {
  libraryIdParam,
  listMaterialsQuery,
  parentQuery,
  savedMaterialParam,
  signedTokenParam,
  studentCreateMaterialSchema,
} from "../validators/library.validator.js";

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
 * Student and lecturer library reads, student uploads, saved items, entitlements, and authorised PDF access.
 *
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   academicService: ReturnType<typeof import("../services/academic.service.js").createAcademicService>,
 *   materialService: ReturnType<typeof import("../services/material.service.js").createMaterialService>,
 *   uploadPdf?: import("express").RequestHandler
 * }} deps
 */
export function libraryRouter({ auth, academicService, materialService, uploadPdf }) {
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
  if (uploadPdf) {
    router.post(
      "/materials",
      uploadPdf,
      cleanupOnValidationError(validate({ body: studentCreateMaterialSchema })),
      controller.uploadMaterial,
    );
  }
  router.get("/my-uploads", validate({ query: listMaterialsQuery }), controller.listMyUploads);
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
