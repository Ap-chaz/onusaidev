import { cleanupUploadedFile } from "../middleware/upload.js";
import { requestContext } from "../utils/request-context.js";

/**
 * @param {{
 *   academicService: ReturnType<typeof import("../services/academic.service.js").createAcademicService>,
 *   materialService: ReturnType<typeof import("../services/material.service.js").createMaterialService>
 * }} deps
 */
export function createAdminLibraryController({ academicService, materialService }) {
  const actorContext = (req) => ({
    actor: req.user,
    ...requestContext(req),
  });

  return {
    /** @type {import("express").RequestHandler} */
    async createInstitution(req, res) {
      res
        .status(201)
        .json({ data: await academicService.createInstitution(req.body, actorContext(req)) });
    },

    /** @type {import("express").RequestHandler} */
    async createProgramme(req, res) {
      res
        .status(201)
        .json({ data: await academicService.createProgramme(req.body, actorContext(req)) });
    },

    /** @type {import("express").RequestHandler} */
    async createYear(req, res) {
      res.status(201).json({ data: await academicService.createYear(req.body, actorContext(req)) });
    },

    /** @type {import("express").RequestHandler} */
    async createSemester(req, res) {
      res
        .status(201)
        .json({ data: await academicService.createSemester(req.body, actorContext(req)) });
    },

    /** @type {import("express").RequestHandler} */
    async createUnit(req, res) {
      res.status(201).json({ data: await academicService.createUnit(req.body, actorContext(req)) });
    },

    /** @type {import("express").RequestHandler} */
    async getOverview(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json(await materialService.getOverview());
    },

    /** @type {import("express").RequestHandler} */
    async listMaterials(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json(await materialService.listAdminMaterials(req.validatedQuery));
    },

    /** @type {import("express").RequestHandler} */
    async uploadMaterial(req, res) {
      let created;
      try {
        created = await materialService.createMaterial(
          { body: req.body, file: req.file },
          actorContext(req),
        );
      } finally {
        await cleanupUploadedFile(req.file?.path);
      }
      res.status(201).json({ data: created });
    },

    /** @type {import("express").RequestHandler} */
    async updateMaterial(req, res) {
      const updated = await materialService.updateMaterial(
        { id: req.params.id, patch: req.body },
        actorContext(req),
      );
      res.json({ data: updated });
    },

    /** @type {import("express").RequestHandler} */
    async replaceMaterialFile(req, res) {
      let updated;
      try {
        updated = await materialService.replaceMaterialFile(
          { id: req.params.id, file: req.file },
          actorContext(req),
        );
      } finally {
        await cleanupUploadedFile(req.file?.path);
      }
      res.json({ data: updated });
    },

    /** @type {import("express").RequestHandler} */
    async publishMaterial(req, res) {
      const updated = await materialService.setPublicationStatus(
        { id: req.params.id, status: "PUBLISHED" },
        actorContext(req),
      );
      res.json({ data: updated });
    },

    /** @type {import("express").RequestHandler} */
    async approveMaterial(req, res) {
      const result = await materialService.approveMaterial(req.params.id, actorContext(req));
      res.json(result);
    },

    /** @type {import("express").RequestHandler} */
    async retryIndexing(req, res) {
      const result = await materialService.retryIndexing(req.params.id, actorContext(req));
      res.json(result);
    },

    /** @type {import("express").RequestHandler} */
    async rejectMaterial(req, res) {
      const updated = await materialService.rejectMaterial(
        { id: req.params.id, reason: req.body.reason },
        actorContext(req),
      );
      res.json({ data: updated });
    },

    /** @type {import("express").RequestHandler} */
    async unpublishMaterial(req, res) {
      const updated = await materialService.setPublicationStatus(
        { id: req.params.id, status: "UNPUBLISHED" },
        actorContext(req),
      );
      res.json({ data: updated });
    },

    /** @type {import("express").RequestHandler} */
    async archiveMaterial(req, res) {
      const updated = await materialService.setPublicationStatus(
        { id: req.params.id, status: "ARCHIVED" },
        actorContext(req),
      );
      res.json({ data: updated });
    },

    /** @type {import("express").RequestHandler} */
    async deleteMaterial(req, res) {
      await materialService.deleteMaterial(req.params.id, actorContext(req));
      res.status(204).end();
    },

    /** @type {import("express").RequestHandler} */
    async listUploads(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json(await materialService.listUploads(req.validatedQuery));
    },

    /** @type {import("express").RequestHandler} */
    async listAccessEvents(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json(await materialService.listAccessEvents(req.validatedQuery));
    },

    /** @type {import("express").RequestHandler} */
    async listEntitlements(req, res) {
      res.setHeader("Cache-Control", "no-store");
      const userId = typeof req.query.userId === "string" ? req.query.userId : undefined;
      res.json({ data: await materialService.listAllEntitlements({ userId }) });
    },

    /** @type {import("express").RequestHandler} */
    async grantEntitlement(req, res) {
      const created = await materialService.grantEntitlement(req.body, actorContext(req));
      res.status(201).json({ data: created });
    },

    /** @type {import("express").RequestHandler} */
    async revokeEntitlement(req, res) {
      const updated = await materialService.revokeEntitlement(req.params.id, actorContext(req));
      res.json({ data: updated });
    },
  };
}
