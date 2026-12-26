import { cleanupUploadedFile } from "../middleware/upload.js";
import { notFound } from "../utils/app-error.js";
import { requestContext } from "../utils/request-context.js";

/**
 * @param {{
 *   academicService: ReturnType<typeof import("../services/academic.service.js").createAcademicService>,
 *   materialService: ReturnType<typeof import("../services/material.service.js").createMaterialService>
 * }} deps
 */
export function createLibraryController({ academicService, materialService }) {
  return {
    /** @type {import("express").RequestHandler} */
    async listInstitutions(_req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await academicService.listInstitutions() });
    },

    /** @type {import("express").RequestHandler} */
    async listProgrammes(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({
        data: await academicService.listProgrammes(req.validatedQuery.institutionId ?? null),
      });
    },

    /** @type {import("express").RequestHandler} */
    async listYears(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await academicService.listYears(req.validatedQuery.programmeId ?? null) });
    },

    /** @type {import("express").RequestHandler} */
    async listSemesters(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await academicService.listSemesters(req.validatedQuery.yearId ?? null) });
    },

    /** @type {import("express").RequestHandler} */
    async listUnits(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await academicService.listUnits(req.validatedQuery.semesterId ?? null) });
    },

    /** @type {import("express").RequestHandler} */
    async getUnit(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await academicService.getUnit(req.params.id) });
    },

    /** @type {import("express").RequestHandler} */
    async listMaterials(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json(await materialService.listPublishedMaterials(req.validatedQuery));
    },

    /** @type {import("express").RequestHandler} */
    async getMaterial(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await materialService.getPublishedMaterial(req.params.id, req.user) });
    },

    /** @type {import("express").RequestHandler} */
    async previewMaterial(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json(
        await materialService.authorizeMaterialAccess({
          id: req.params.id,
          user: req.user,
          action: "PREVIEW",
          context: requestContext(req),
        }),
      );
    },

    /** @type {import("express").RequestHandler} */
    async downloadMaterial(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json(
        await materialService.authorizeMaterialAccess({
          id: req.params.id,
          user: req.user,
          action: "DOWNLOAD",
          context: requestContext(req),
        }),
      );
    },

    /** @type {import("express").RequestHandler} */
    async serveSignedLocalFile(req, res) {
      const file = await materialService.readSignedLocalFile(req.params.token, req.user);
      if (!file) throw notFound("This document link has expired or is not valid.");

      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.removeHeader("X-Frame-Options");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `${file.disposition}; filename="${file.filename}"`);
      res.status(200).send(file.buffer);
    },

    /** @type {import("express").RequestHandler} */
    async listSaved(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await materialService.listSaved(req.user.id) });
    },

    /** @type {import("express").RequestHandler} */
    async saveMaterial(req, res) {
      res.json({ data: await materialService.saveMaterial(req.user.id, req.params.materialId) });
    },

    /** @type {import("express").RequestHandler} */
    async removeSaved(req, res) {
      res.json({
        data: await materialService.removeSavedMaterial(req.user.id, req.params.materialId),
      });
    },

    /** @type {import("express").RequestHandler} */
    async getEntitlements(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json(await materialService.getUserEntitlements(req.user));
    },

    /** @type {import("express").RequestHandler} */
    async listMyUploads(req, res) {
      res.setHeader("Cache-Control", "no-store");
      res.json(await materialService.listMyUploads(req.user.id, req.validatedQuery));
    },

    /** @type {import("express").RequestHandler} */
    async uploadMaterial(req, res) {
      try {
        const material = await materialService.createStudentMaterial(
          { body: req.body, file: req.file },
          { actor: req.user, ...requestContext(req) },
        );
        res.status(201).json({ data: material });
      } finally {
        if (req.file?.path) {
          await cleanupUploadedFile(req.file.path);
        }
      }
    },
  };
}
