import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import { AppError, badRequest, notFound } from "../utils/app-error.js";
import { toMaterialDto } from "../utils/dto.js";
import { indexPdfForCorpus } from "./lecturer.service.js";
import { inspectPdfBuffer, sanitizePdfFilename, sha256Buffer } from "../utils/pdf.js";

/**
 * @param {Date} now
 * @returns {string}
 */
function newStorageKey(now) {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `materials/${year}/${month}/${randomUUID()}.pdf`;
}

/**
 * Academic Library materials, PDF security workflow, saved items, and entitlements.
 *
 * @param {{
 *   repos: ReturnType<typeof import("../repositories/index.js").createRepositories>,
 *   storage: ReturnType<typeof import("../integrations/storage.js").createStorageClient>,
 *   scanner: ReturnType<typeof import("../integrations/scanner.js").createMalwareScanner>,
 *   config: import("../config/env.js").AppConfig,
 *   logger: import("pino").Logger,
 *   now?: () => Date
 * }} deps
 */
export function createMaterialService({
  repos,
  storage,
  scanner,
  config,
  logger,
  now = () => new Date(),
}) {
  /**
   * @param {{ actor?: any, action: string, targetType?: string, targetId?: string | null,
   *   detail: string, outcome?: "SUCCESS" | "FAILURE" } & Record<string, any>} entry
   */
  async function audit(entry) {
    try {
      await repos.audit.record({
        actorId: entry.actor?.id ?? null,
        actorLabel: entry.actor?.email ?? "unknown",
        action: entry.action.slice(0, 80),
        targetType: entry.targetType ?? "material",
        targetId: entry.targetId ?? null,
        detail: entry.detail.slice(0, 500),
        outcome: entry.outcome ?? "SUCCESS",
        ipAddress: entry.ip ?? null,
        userAgent: entry.userAgent?.slice(0, 255) ?? null,
        requestId: entry.requestId ?? null,
      });
    } catch (error) {
      logger.warn({ err: error }, "Audit write failed");
    }
  }

  /**
   * Read, validate, and malware-scan an uploaded PDF before storage.
   *
   * @param {{ file: { path?: string, buffer?: Buffer, originalname?: string, mimetype?: string, size?: number } | undefined, actor: any, context: Record<string, any> }} input
   */
  async function processUploadedPdf({ file, actor, context }) {
    if (!file) {
      throw badRequest("Attach a PDF document to upload.");
    }
    const originalFilename = sanitizePdfFilename(file.originalname || "document.pdf");
    if (!/\.pdf$/i.test(file.originalname || "")) {
      throw badRequest("Only PDF files are accepted (.pdf).");
    }
    if (file.mimetype && file.mimetype !== "application/pdf") {
      throw badRequest("Only PDF documents (application/pdf) are accepted.");
    }

    const buffer = file.buffer ?? (file.path ? await readFile(file.path) : Buffer.alloc(0));
    if (buffer.length === 0) {
      throw badRequest("The uploaded PDF file is empty.");
    }
    if (buffer.length > config.maxPdfBytes) {
      throw badRequest(
        `This PDF exceeds the ${Math.round(config.maxPdfBytes / (1024 * 1024))} MB limit.`,
      );
    }

    const sha256 = sha256Buffer(buffer);
    const scan = await scanner.scanBuffer({ buffer, filename: originalFilename });

    if (scan.status === "INFECTED") {
      const quarantinedFile = await repos.materials.createFileObject({
        storageKey: `quarantine/${randomUUID()}`,
        originalFilename,
        mimeType: "application/pdf",
        byteSize: buffer.length,
        sha256,
        scanStatus: "INFECTED",
        quarantined: true,
        scanDetail: scan.detail,
        uploadedBy: actor?.id ?? null,
      });
      await audit({
        actor,
        action: "library.upload_quarantined",
        targetType: "file_object",
        targetId: quarantinedFile.id,
        detail: `Quarantined ${originalFilename}: ${scan.detail}`,
        outcome: "FAILURE",
        ...context,
      });
      throw new AppError(
        422,
        "FILE_QUARANTINED",
        "The uploaded file failed security scanning and was quarantined.",
      );
    }

    if (scan.status === "FAILED") {
      await repos.materials.createFileObject({
        storageKey: `rejected/${randomUUID()}`,
        originalFilename,
        mimeType: "application/pdf",
        byteSize: buffer.length,
        sha256,
        scanStatus: "FAILED",
        quarantined: false,
        scanDetail: scan.detail,
        uploadedBy: actor?.id ?? null,
      });
      await audit({
        actor,
        action: "library.upload_scan_failed",
        targetType: "file_object",
        detail: `Scan failed for ${originalFilename}: ${scan.detail}`,
        outcome: "FAILURE",
        ...context,
      });
      throw new AppError(503, "SCANNER_UNAVAILABLE", scan.detail);
    }

    const structure = inspectPdfBuffer(buffer);
    if (!structure.valid) {
      throw badRequest(structure.reason ?? "The uploaded file is not a valid PDF.");
    }

    const storageKey = newStorageKey(now());
    return {
      buffer,
      fileObject: {
        storageKey,
        originalFilename,
        mimeType: "application/pdf",
        byteSize: buffer.length,
        sha256,
        scanStatus: "CLEAN",
        quarantined: false,
        scanDetail: scan.detail,
        uploadedBy: actor?.id ?? null,
      },
    };
  }

  /** @param {string} id */
  async function requireMaterial(id) {
    const material = await repos.materials.findById(id);
    if (!material) throw notFound("This material was not found.");
    return material;
  }

  /** @param {string} unitId */
  async function resolveUnitHierarchy(unitId) {
    const unit = await repos.academic.findUnit(unitId);
    if (!unit) throw notFound("This academic unit was not found.");
    if (!unit.institutionId || !unit.programmeId || !unit.yearId || !unit.semesterId) {
      throw new AppError(500, "INTERNAL_ERROR", "Unit hierarchy is incomplete.");
    }
    return unit;
  }

  return {
    // ---- Student & lecturer reads ----------------------------------------------------------
    /** @param {Record<string, any>} filters */
    async listPublishedMaterials(filters) {
      const result = await repos.materials.list({ ...filters, publishedOnly: true });
      return {
        data: result.data.map(toMaterialDto),
        meta: { page: filters.page, pageSize: filters.pageSize, total: result.total },
      };
    },

    /** @param {string} id */
    async getPublishedMaterial(id) {
      const material = await requireMaterial(id);
      if (material.status !== "PUBLISHED") {
        throw notFound("This material was not found.");
      }
      return toMaterialDto(material);
    },

    /**
     * Authorise and issue a short-lived signed URL for preview (`inline`) or download (`attachment`).
     *
     * @param {{ id: string, user: any, action: "PREVIEW" | "DOWNLOAD", context: Record<string, any> }} input
     */
    async authorizeMaterialAccess({ id, user, action, context }) {
      const material = await requireMaterial(id);
      const isAdmin = user.role === "ADMIN";

      if (material.status !== "PUBLISHED" && !isAdmin) {
        await repos.materials
          .recordAccessEvent({
            materialId: material.id,
            userId: user.id,
            action: "DENIED",
            outcome: "DENIED",
            reason: "NOT_PUBLISHED",
            ipAddress: context.ip ?? null,
            userAgent: context.userAgent?.slice(0, 255) ?? null,
          })
          .catch(() => undefined);
        throw notFound("This material was not found.");
      }

      if (material.accessLevel === "PREMIUM" && !isAdmin) {
        const entitled = await repos.materials.hasActiveEntitlement({
          userId: user.id,
          materialId: material.id,
          programmeId: material.programmeId,
          at: now(),
        });
        if (!entitled) {
          await repos.materials
            .recordAccessEvent({
              materialId: material.id,
              userId: user.id,
              action: "DENIED",
              outcome: "DENIED",
              reason: "ENTITLEMENT_REQUIRED",
              ipAddress: context.ip ?? null,
              userAgent: context.userAgent?.slice(0, 255) ?? null,
            })
            .catch(() => undefined);
          throw new AppError(
            403,
            "ENTITLEMENT_REQUIRED",
            "An active premium entitlement is required to access this material.",
          );
        }
      }

      if (!material.storageKey) {
        throw notFound("No PDF file is attached to this material.");
      }

      const disposition = action === "DOWNLOAD" ? "attachment" : "inline";
      const signed = await storage.createSignedUrl({
        key: material.storageKey,
        filename: material.fileName ?? `${material.title}.pdf`,
        disposition,
      });

      if (action === "DOWNLOAD") {
        await repos.materials.incrementDownloadCount(material.id);
      }
      await repos.materials
        .recordAccessEvent({
          materialId: material.id,
          userId: user.id,
          action,
          outcome: "ALLOWED",
          ipAddress: context.ip ?? null,
          userAgent: context.userAgent?.slice(0, 255) ?? null,
        })
        .catch(() => undefined);

      return {
        url: signed.url,
        expiresAt: signed.expiresAt,
        file: {
          name: material.fileName ?? "document.pdf",
          sizeBytes: material.fileSizeBytes,
          mimeType: "application/pdf",
        },
      };
    },

    /** @param {string} token */
    readSignedLocalFile(token) {
      return storage.readSignedLocalFile(token);
    },

    // ---- Saved materials -------------------------------------------------------------------
    /** @param {string} userId */
    listSaved(userId) {
      return repos.materials.listSaved(userId);
    },

    /** @param {string} userId @param {string} materialId */
    async saveMaterial(userId, materialId) {
      const material = await requireMaterial(materialId);
      if (material.status !== "PUBLISHED") {
        throw notFound("This material was not found.");
      }
      await repos.materials.saveMaterial(userId, materialId);
      return repos.materials.listSaved(userId);
    },

    /** @param {string} userId @param {string} materialId */
    async removeSavedMaterial(userId, materialId) {
      await repos.materials.removeSavedMaterial(userId, materialId);
      return repos.materials.listSaved(userId);
    },

    // ---- Entitlements ----------------------------------------------------------------------
    /** @param {any} user */
    async getUserEntitlements(user) {
      const list = await repos.materials.listEntitlements({ userId: user.id });
      const active =
        user.role === "ADMIN" ||
        (await repos.materials.hasActiveEntitlement({ userId: user.id, at: now() }));
      return { premiumUnlocked: active, entitlements: list };
    },

    /** @param {{ userId?: string }} [filters] */
    listAllEntitlements(filters) {
      return repos.materials.listEntitlements(filters);
    },

    /**
     * @param {{ userId: string, scope?: string, targetId?: string | null, source?: string, expiresAt?: string | null, note?: string | null }} input
     * @param {Record<string, any>} context
     */
    async grantEntitlement(input, context) {
      const user = await repos.users.findById(input.userId);
      if (!user) throw notFound("This user was not found.");

      const record = await repos.materials.createEntitlement({
        userId: user.id,
        scope: input.scope ?? "ALL_PREMIUM",
        targetId: input.targetId ?? null,
        source: input.source ?? "ADMIN_GRANT",
        startsAt: now(),
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        grantedBy: context.actor?.id ?? null,
        note: input.note ?? null,
      });

      await audit({
        actor: context.actor,
        action: "library.entitlement_grant",
        targetType: "entitlement",
        targetId: record.id,
        detail: `Granted ${record.scope} entitlement to ${user.email}`,
        ...context,
      });

      return record;
    },

    /**
     * @param {string} id
     * @param {Record<string, any>} context
     */
    async revokeEntitlement(id, context) {
      const updated = await repos.materials.revokeEntitlement(id, now());
      if (!updated) throw notFound("This entitlement was not found.");

      await audit({
        actor: context.actor,
        action: "library.entitlement_revoke",
        targetType: "entitlement",
        targetId: id,
        detail: `Revoked entitlement ${id} for user ${updated.userId}`,
        ...context,
      });

      return updated;
    },

    // ---- Admin library management ----------------------------------------------------------
    async getOverview() {
      const overview = await repos.materials.getOverview();
      return {
        ...overview,
        recentUploads: overview.recentUploads.map(toMaterialDto),
      };
    },

    /** @param {string} userId @param {Record<string, any>} [filters] */
    async listMyUploads(userId, filters = {}) {
      const result = await repos.materials.list({
        ...filters,
        createdBy: userId,
        publishedOnly: false,
      });
      return {
        data: result.data.map(toMaterialDto),
        meta: {
          page: filters.page ?? 1,
          pageSize: filters.pageSize ?? 50,
          total: result.total,
        },
      };
    },

    /**
     * Student upload: forces free access and auto-publishes immediately, indexing into Onus AI.
     *
     * @param {{ body: Record<string, any>, file: any }} input
     * @param {Record<string, any>} context
     */
    createStudentMaterial({ body, file }, context) {
      return this.createMaterial(
        {
          body: {
            ...body,
            access: "free",
            status: "published",
          },
          file,
        },
        context,
      );
    },

    /** @param {Record<string, any>} filters */
    async listAdminMaterials(filters) {
      const result = await repos.materials.list({ ...filters, publishedOnly: false });
      return {
        data: result.data.map(toMaterialDto),
        meta: { page: filters.page, pageSize: filters.pageSize, total: result.total },
      };
    },

    /**
     * @param {{ body: Record<string, any>, file: any }} input
     * @param {Record<string, any>} context
     */
    async createMaterial({ body, file }, context) {
      const unit = await resolveUnitHierarchy(body.unitId);
      const { buffer, fileObject } = await processUploadedPdf({
        file,
        actor: context.actor,
        context,
      });

      await storage.putPdf({ key: fileObject.storageKey, buffer });

      const status = body.status === "published" ? "PUBLISHED" : "DRAFT";
      let created;
      try {
        created = await repos.materials.createMaterialWithVersion({
          material: {
            title: body.title.trim(),
            description: body.description.trim(),
            institutionId: unit.institutionId,
            programmeId: unit.programmeId,
            yearId: unit.yearId,
            semesterId: unit.semesterId,
            unitId: unit.id,
            category: body.category,
            accessLevel: body.access === "premium" ? "PREMIUM" : "FREE",
            status,
            lectureDate: body.lectureDate || null,
            createdBy: context.actor?.id ?? null,
            publishedAt: status === "PUBLISHED" ? now() : null,
          },
          fileObject,
        });
      } catch (error) {
        await storage.deleteObject(fileObject.storageKey);
        throw error;
      }

      if (typeof repos.lecturer?.replaceDocumentChunks === "function") {
        try {
          await indexPdfForCorpus({
            lecRepo: repos.lecturer,
            documentId: created.id,
            sourceFile: fileObject.originalFilename,
            buffer,
          });
        } catch (err) {
          logger.warn({ err, documentId: created.id }, "PDF chunk indexing failed");
        }
      }

      await audit({
        actor: context.actor,
        action: "library.material_upload",
        targetId: created.id,
        detail: `Uploaded ${created.title} (${status.toLowerCase()})`,
        ...context,
      });

      return toMaterialDto(created);
    },

    /**
     * @param {{ id: string, patch: Record<string, any> }} input
     * @param {Record<string, any>} context
     */
    async updateMaterial({ id, patch }, context) {
      await requireMaterial(id);
      const update = {};
      if (patch.title !== undefined) update.title = patch.title.trim();
      if (patch.description !== undefined) update.description = patch.description.trim();
      if (patch.category !== undefined) update.category = patch.category;
      if (patch.access !== undefined) {
        update.accessLevel = patch.access === "premium" ? "PREMIUM" : "FREE";
      }
      if (patch.lectureDate !== undefined) {
        update.lectureDate = patch.lectureDate ? patch.lectureDate : null;
      }
      if (patch.unitId !== undefined) {
        const unit = await resolveUnitHierarchy(patch.unitId);
        update.unitId = unit.id;
        update.semesterId = unit.semesterId;
        update.yearId = unit.yearId;
        update.programmeId = unit.programmeId;
        update.institutionId = unit.institutionId;
      }

      const updated = await repos.materials.update(id, update);
      await audit({
        actor: context.actor,
        action: "library.material_update",
        targetId: id,
        detail: `Updated metadata (${Object.keys(update).join(", ")})`,
        ...context,
      });

      return toMaterialDto(updated);
    },

    /**
     * @param {{ id: string, file: any }} input
     * @param {Record<string, any>} context
     */
    async replaceMaterialFile({ id, file }, context) {
      await requireMaterial(id);
      const { buffer, fileObject } = await processUploadedPdf({
        file,
        actor: context.actor,
        context,
      });

      await storage.putPdf({ key: fileObject.storageKey, buffer });

      let updated;
      try {
        updated = await repos.materials.replaceMaterialFile({
          materialId: id,
          fileObject,
          uploadedBy: context.actor?.id ?? null,
        });
      } catch (error) {
        await storage.deleteObject(fileObject.storageKey);
        throw error;
      }

      if (typeof repos.lecturer?.replaceDocumentChunks === "function") {
        try {
          await indexPdfForCorpus({
            lecRepo: repos.lecturer,
            documentId: id,
            sourceFile: fileObject.originalFilename,
            buffer,
          });
        } catch (err) {
          logger.warn({ err, documentId: id }, "Replacement PDF chunk indexing failed");
        }
      }

      await audit({
        actor: context.actor,
        action: "library.material_replace_file",
        targetId: id,
        detail: `Replaced PDF with ${fileObject.originalFilename} (v${updated.versionNumber})`,
        ...context,
      });

      return toMaterialDto(updated);
    },

    /**
     * @param {{ id: string, status: "PUBLISHED" | "UNPUBLISHED" | "ARCHIVED" }} input
     * @param {Record<string, any>} context
     */
    async setPublicationStatus({ id, status }, context) {
      await requireMaterial(id);
      const patch = {
        status,
        ...(status === "PUBLISHED" ? { publishedAt: now() } : {}),
      };
      const updated = await repos.materials.update(id, patch);

      await audit({
        actor: context.actor,
        action: `library.material_${status.toLowerCase()}`,
        targetId: id,
        detail: `Set material status to ${status.toLowerCase()}`,
        ...context,
      });

      return toMaterialDto(updated);
    },

    /**
     * Soft-delete a material according to retention rules.
     *
     * @param {string} id
     * @param {Record<string, any>} context
     */
    async deleteMaterial(id, context) {
      const material = await requireMaterial(id);
      await repos.materials.update(id, { status: "ARCHIVED", deletedAt: now() });

      await audit({
        actor: context.actor,
        action: "library.material_delete",
        targetId: id,
        detail: `Soft-deleted material ${material.title}`,
        ...context,
      });
    },

    /** @param {{ page: number, pageSize: number }} input */
    listUploads(input) {
      return repos.materials.listFileObjects(input);
    },

    /** @param {{ page: number, pageSize: number, materialId?: string }} input */
    listAccessEvents(input) {
      return repos.materials.listAccessEvents(input);
    },
  };
}
