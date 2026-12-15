import { requestContext } from "../utils/request-context.js";

/**
 * HTTP handlers for Lecturer Portal endpoints.
 *
 * @param {{
 *   lecturerService: ReturnType<typeof import("../services/lecturer.service.js").createLecturerService>
 * }} deps
 */
export function createLecturerController({ lecturerService }) {
  const actorContext = (req) => ({
    actor: req.user,
    ...requestContext(req),
  });

  return {
    /** @type {import("express").RequestHandler} */
    async getOverview(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await lecturerService.getOverview() });
    },

    /** @type {import("express").RequestHandler} */
    async listClasses(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await lecturerService.listClasses() });
    },

    /** @type {import("express").RequestHandler} */
    async createClass(req, res) {
      res.status(201).json({ data: await lecturerService.createClass(req.body, actorContext(req)) });
    },

    /** @type {import("express").RequestHandler} */
    async updateClass(req, res) {
      res.json({ data: await lecturerService.updateClass(req.params.id, req.body) });
    },

    /** @type {import("express").RequestHandler} */
    async setStudent(req, res) {
      res.json({
        data: await lecturerService.setStudent(
          req.params.id,
          req.params.studentId,
          req.body.action,
          actorContext(req),
        ),
      });
    },

    /** @type {import("express").RequestHandler} */
    async listAssignments(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await lecturerService.listAssignments() });
    },

    /** @type {import("express").RequestHandler} */
    async saveAssignment(req, res) {
      const saved = await lecturerService.saveAssignment(req.body);
      res.status(req.method === "POST" ? 201 : 200).json({ data: saved });
    },

    /** @type {import("express").RequestHandler} */
    async deleteAssignment(req, res) {
      await lecturerService.deleteAssignment(req.params.id);
      res.status(204).end();
    },

    /** @type {import("express").RequestHandler} */
    async duplicateAssignment(req, res) {
      res.status(201).json({ data: await lecturerService.duplicateAssignment(req.params.id) });
    },

    /** @type {import("express").RequestHandler} */
    async nudgeAssignment(req, res) {
      res.json({ data: await lecturerService.nudgeAssignment(req.params.id, actorContext(req)) });
    },

    /** @type {import("express").RequestHandler} */
    async listExams(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await lecturerService.listExams() });
    },

    /** @type {import("express").RequestHandler} */
    async saveExam(req, res) {
      const saved = await lecturerService.saveExam(req.body);
      res.status(req.method === "POST" ? 201 : 200).json({ data: saved });
    },

    /** @type {import("express").RequestHandler} */
    async releaseExam(req, res) {
      res.json({ data: await lecturerService.releaseExam(req.params.id, actorContext(req)) });
    },

    /** @type {import("express").RequestHandler} */
    async deleteExam(req, res) {
      await lecturerService.deleteExam(req.params.id);
      res.status(204).end();
    },

    /** @type {import("express").RequestHandler} */
    async listSubmissions(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await lecturerService.listSubmissions() });
    },

    /** @type {import("express").RequestHandler} */
    async markSubmission(req, res) {
      res.json({
        data: await lecturerService.markSubmission(req.params.id, req.body, actorContext(req)),
      });
    },

    /** @type {import("express").RequestHandler} */
    async exportMarksCsv(req, res) {
      res.json({ data: await lecturerService.exportMarksCsv(req.validatedQuery.classId) });
    },

    /** @type {import("express").RequestHandler} */
    async getClassInsights(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({
        data: await lecturerService.getClassInsights(
          req.validatedQuery.classId,
          req.validatedQuery.days,
        ),
      });
    },

    /** @type {import("express").RequestHandler} */
    async listBriefReviews(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await lecturerService.listBriefReviews() });
    },

    /** @type {import("express").RequestHandler} */
    async reviewBrief(req, res) {
      res.json({
        data: await lecturerService.reviewBrief(req.params.briefId, req.body, actorContext(req)),
      });
    },

    /** @type {import("express").RequestHandler} */
    async listMaterials(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await lecturerService.listMaterials() });
    },

    /** @type {import("express").RequestHandler} */
    async addMaterial(req, res) {
      res.status(201).json({ data: await lecturerService.addMaterial(req.body) });
    },

    /** @type {import("express").RequestHandler} */
    async listDocumentChunks(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await lecturerService.listDocumentChunks(req.params.id) });
    },

    /** @type {import("express").RequestHandler} */
    async sendMaterialToAdmin(req, res) {
      res.json({
        data: await lecturerService.sendMaterialToAdmin(req.params.id, actorContext(req)),
      });
    },

    /** @type {import("express").RequestHandler} */
    async listAnnouncements(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await lecturerService.listAnnouncements() });
    },

    /** @type {import("express").RequestHandler} */
    async createAnnouncement(req, res) {
      res.status(201).json({ data: await lecturerService.createAnnouncement(req.body) });
    },

    /** @type {import("express").RequestHandler} */
    async deleteAnnouncement(req, res) {
      await lecturerService.deleteAnnouncement(req.params.id);
      res.status(204).end();
    },

    /** @type {import("express").RequestHandler} */
    async getSettings(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await lecturerService.getSettings(req.user) });
    },

    /** @type {import("express").RequestHandler} */
    async saveSettings(req, res) {
      res.json({ data: await lecturerService.saveSettings(req.user.id, req.body) });
    },
  };
}
