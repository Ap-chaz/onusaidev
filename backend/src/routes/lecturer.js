import { Router } from "express";

import { createLecturerController } from "../controllers/lecturer.controller.js";
import { validate } from "../middleware/validate.js";
import {
  addMaterialSchema,
  briefIdParamSchema,
  classIdParamSchema,
  classStudentParamSchema,
  createAnnouncementSchema,
  createClassSchema,
  exportMarksQuerySchema,
  idParamSchema,
  insightsQuerySchema,
  markSubmissionSchema,
  reviewBriefSchema,
  saveAssignmentSchema,
  saveExamSchema,
  saveLecturerSettingsSchema,
  setStudentSchema,
  updateClassSchema,
} from "../validators/lecturer.validator.js";

/**
 * Lecturer Portal router (mounted at `/api/lecturer`).
 * Strictly requires `LECTURER` or `ADMIN` (with verified MFA for admins). Students receive 403.
 *
 * @param {{
 *   auth: ReturnType<typeof import("../middleware/auth.js").createAuthMiddleware>,
 *   lecturerService: ReturnType<typeof import("../services/lecturer.service.js").createLecturerService>
 * }} deps
 */
export function lecturerRouter({ auth, lecturerService }) {
  const router = Router();
  const controller = createLecturerController({ lecturerService });

  /** @type {import("express").RequestHandler} */
  const requireAdminMfa = (req, res, next) => {
    if (req.user?.role === "ADMIN") {
      return auth.requireMfaVerified(req, res, next);
    }
    return next();
  };

  router.use(auth.requireAuth, auth.requireRole("LECTURER", "ADMIN"), requireAdminMfa);

  router.get("/overview", controller.getOverview);

  router.get("/classes", controller.listClasses);
  router.post("/classes", validate({ body: createClassSchema }), controller.createClass);
  router.patch(
    "/classes/:id",
    validate({ params: classIdParamSchema, body: updateClassSchema }),
    controller.updateClass,
  );
  router.post(
    "/classes/:id/students/:studentId",
    validate({ params: classStudentParamSchema, body: setStudentSchema }),
    controller.setStudent,
  );

  router.get("/v2/assignments", controller.listAssignments);
  router.post("/v2/assignments", validate({ body: saveAssignmentSchema }), controller.saveAssignment);
  router.put("/v2/assignments", validate({ body: saveAssignmentSchema }), controller.saveAssignment);
  router.delete(
    "/v2/assignments/:id",
    validate({ params: idParamSchema }),
    controller.deleteAssignment,
  );
  router.post(
    "/v2/assignments/:id/duplicate",
    validate({ params: idParamSchema }),
    controller.duplicateAssignment,
  );
  router.post(
    "/v2/assignments/:id/nudge",
    validate({ params: idParamSchema }),
    controller.nudgeAssignment,
  );

  router.get("/exams", controller.listExams);
  router.post("/exams", validate({ body: saveExamSchema }), controller.saveExam);
  router.put("/exams", validate({ body: saveExamSchema }), controller.saveExam);
  router.post("/exams/:id/release", validate({ params: idParamSchema }), controller.releaseExam);
  router.delete("/exams/:id", validate({ params: idParamSchema }), controller.deleteExam);

  router.get("/submissions", controller.listSubmissions);
  router.post(
    "/submissions/:id/mark",
    validate({ params: idParamSchema, body: markSubmissionSchema }),
    controller.markSubmission,
  );
  router.get(
    "/submissions/export",
    validate({ query: exportMarksQuerySchema }),
    controller.exportMarksCsv,
  );

  router.get(
    "/insights",
    validate({ query: insightsQuerySchema }),
    controller.getClassInsights,
  );

  router.get("/brief-reviews", controller.listBriefReviews);
  router.post(
    "/brief-reviews/:briefId",
    validate({ params: briefIdParamSchema, body: reviewBriefSchema }),
    controller.reviewBrief,
  );

  router.get(
    "/documents/:id/chunks",
    validate({ params: idParamSchema }),
    controller.listDocumentChunks,
  );
  router.get("/materials", controller.listMaterials);
  router.post("/materials", validate({ body: addMaterialSchema }), controller.addMaterial);
  router.post(
    "/materials/:id/submit",
    validate({ params: idParamSchema }),
    controller.sendMaterialToAdmin,
  );

  router.get("/announcements", controller.listAnnouncements);
  router.post(
    "/announcements",
    validate({ body: createAnnouncementSchema }),
    controller.createAnnouncement,
  );
  router.delete(
    "/announcements/:id",
    validate({ params: idParamSchema }),
    controller.deleteAnnouncement,
  );

  router.get("/settings", controller.getSettings);
  router.put(
    "/settings",
    validate({ body: saveLecturerSettingsSchema }),
    controller.saveSettings,
  );

  return router;
}
