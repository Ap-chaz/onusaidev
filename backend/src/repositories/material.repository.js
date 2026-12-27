import { randomUUID } from "node:crypto";

/** Column allowlist for material metadata/status updates. */
const UPDATABLE = Object.freeze({
  title: "title",
  description: "description",
  institutionId: "institution_id",
  programmeId: "programme_id",
  yearId: "year_id",
  semesterId: "semester_id",
  unitId: "unit_id",
  sharedUnitCode: "shared_unit_code",
  category: "category",
  accessLevel: "access_level",
  status: "status",
  reviewStatus: "review_status",
  rejectionReason: "rejection_reason",
  reviewedBy: "reviewed_by",
  reviewedAt: "reviewed_at",
  uploaderRole: "uploader_role",
  indexingStatus: "indexing_status",
  indexingError: "indexing_error",
  lectureDate: "lecture_date",
  publishedAt: "published_at",
  deletedAt: "deleted_at",
});

const MATERIAL_SELECT = `SELECT m.*,
    mv.version_number AS version_number,
    fo.id AS file_object_id,
    fo.storage_key AS storage_key,
    fo.original_filename AS file_name,
    fo.byte_size AS file_size_bytes,
    fo.mime_type AS file_mime_type,
    fo.scan_status AS scan_status
  FROM materials m
  LEFT JOIN material_versions mv ON mv.id = m.current_version_id
  LEFT JOIN file_objects fo ON fo.id = mv.file_object_id`;

/** @param {any} row */
function materialRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    institutionId: row.institution_id,
    programmeId: row.programme_id,
    yearId: row.year_id,
    semesterId: row.semester_id,
    unitId: row.unit_id,
    sharedUnitCode: row.shared_unit_code ?? null,
    category: row.category,
    accessLevel: row.access_level,
    status: row.status,
    reviewStatus: row.review_status ?? "APPROVED",
    rejectionReason: row.rejection_reason ?? null,
    reviewedBy: row.reviewed_by ?? null,
    reviewedAt: row.reviewed_at ?? null,
    uploaderRole: row.uploader_role ?? "ADMIN",
    indexingStatus: row.indexing_status ?? "NONE",
    indexingError: row.indexing_error ?? null,
    lectureDate: row.lecture_date ?? null,
    currentVersionId: row.current_version_id ?? null,
    versionNumber: Number(row.version_number ?? 1),
    fileObjectId: row.file_object_id ?? null,
    storageKey: row.storage_key ?? null,
    fileName: row.file_name ?? null,
    fileSizeBytes: Number(row.file_size_bytes ?? 0),
    fileMimeType: row.file_mime_type ?? "application/pdf",
    scanStatus: row.scan_status ?? null,
    createdBy: row.created_by ?? null,
    downloadCount: Number(row.download_count ?? 0),
    publishedAt: row.published_at ?? null,
    deletedAt: row.deleted_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** @param {any} row */
function fileObjectRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    storageKey: row.storage_key,
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    byteSize: Number(row.byte_size),
    sha256: row.sha256,
    scanStatus: row.scan_status,
    quarantined: Boolean(row.quarantined),
    scanDetail: row.scan_detail ?? null,
    uploadedBy: row.uploaded_by ?? null,
    createdAt: row.created_at,
  };
}

/** @param {any} row */
function entitlementRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    scope: row.scope,
    targetId: row.target_id ?? null,
    source: row.source,
    status: row.status,
    startsAt: row.starts_at,
    expiresAt: row.expires_at ?? null,
    revokedAt: row.revoked_at ?? null,
    grantedBy: row.granted_by ?? null,
    note: row.note ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** @param {any} row */
function accessEventRow(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    materialId: row.material_id,
    userId: row.user_id ?? null,
    action: row.action,
    outcome: row.outcome,
    reason: row.reason ?? null,
    ipAddress: row.ip_address ?? null,
    userAgent: row.user_agent ?? null,
    createdAt: row.created_at,
  };
}

/**
 * @param {Record<string, any>} filters
 */
function buildMaterialFilters(filters = {}) {
  const clauses = ["m.deleted_at IS NULL"];
  const values = [];

  if (filters.publishedOnly) {
    clauses.push("m.status = 'PUBLISHED' AND m.review_status = 'APPROVED'");
  } else if (filters.status) {
    clauses.push("m.status = ?");
    values.push(String(filters.status).toUpperCase());
  }

  if (filters.reviewStatus) {
    clauses.push("m.review_status = ?");
    values.push(String(filters.reviewStatus).toUpperCase());
  }
  if (filters.uploaderRole) {
    clauses.push("m.uploader_role = ?");
    values.push(String(filters.uploaderRole).toUpperCase());
  }

  if (filters.createdBy) {
    clauses.push("m.created_by = ?");
    values.push(filters.createdBy);
  }
  const sharedCodeMatchSql = `(su.code = m.shared_unit_code OR (m.shared_unit_code IN ('LLB106', 'LLB115') AND su.code IN ('LLB106', 'LLB115')))`;
  if (filters.institutionId) {
    clauses.push(
      `(m.institution_id = ? OR (m.shared_unit_code IS NOT NULL AND EXISTS (
         SELECT 1 FROM units su
         JOIN semesters ss ON ss.id = su.semester_id
         JOIN academic_years sy ON sy.id = ss.year_id
         JOIN academic_programmes sp ON sp.id = sy.programme_id
         WHERE ${sharedCodeMatchSql} AND sp.institution_id = ?
       )))`,
    );
    values.push(filters.institutionId, filters.institutionId);
  }
  if (filters.programmeId) {
    clauses.push(
      `(m.programme_id = ? OR (m.shared_unit_code IS NOT NULL AND EXISTS (
         SELECT 1 FROM units su
         JOIN semesters ss ON ss.id = su.semester_id
         JOIN academic_years sy ON sy.id = ss.year_id
         WHERE ${sharedCodeMatchSql} AND sy.programme_id = ?
       )))`,
    );
    values.push(filters.programmeId, filters.programmeId);
  }
  if (filters.yearId) {
    clauses.push(
      `(m.year_id = ? OR (m.shared_unit_code IS NOT NULL AND EXISTS (
         SELECT 1 FROM units su
         JOIN semesters ss ON ss.id = su.semester_id
         WHERE ${sharedCodeMatchSql} AND ss.year_id = ?
       )))`,
    );
    values.push(filters.yearId, filters.yearId);
  }
  if (filters.semesterId) {
    clauses.push(
      `(m.semester_id = ? OR (m.shared_unit_code IS NOT NULL AND EXISTS (
         SELECT 1 FROM units su
         WHERE ${sharedCodeMatchSql} AND su.semester_id = ?
       )))`,
    );
    values.push(filters.semesterId, filters.semesterId);
  }
  if (filters.unitId) {
    clauses.push(
      `(m.unit_id = ? OR (m.shared_unit_code IS NOT NULL AND EXISTS (
         SELECT 1 FROM units su
         WHERE su.id = ? AND ${sharedCodeMatchSql}
       )))`,
    );
    values.push(filters.unitId, filters.unitId);
  }
  if (filters.category) {
    clauses.push("m.category = ?");
    values.push(filters.category);
  }
  if (filters.access) {
    clauses.push("m.access_level = ?");
    values.push(String(filters.access).toUpperCase());
  }
  if (filters.q) {
    const pattern = `%${String(filters.q).replace(/[%_\\]/g, "\\$&")}%`;
    clauses.push("(m.title LIKE ? OR m.description LIKE ? OR fo.original_filename LIKE ?)");
    values.push(pattern, pattern, pattern);
  }

  return { where: `WHERE ${clauses.join(" AND ")}`, values };
}

/**
 * @param {string | undefined} sort
 * @returns {string}
 */
function sortClause(sort) {
  switch (sort) {
    case "popular":
      return "m.download_count DESC, m.created_at DESC";
    case "title":
      return "m.title ASC, m.created_at DESC";
    case "oldest":
      return "m.created_at ASC";
    case "recent":
    default:
      return "m.created_at DESC";
  }
}

/**
 * @param {import("mysql2/promise").Pool} pool
 */
export function createMaterialRepository(pool) {
  /**
   * @param {string} id
   * @param {import("mysql2/promise").Pool | import("mysql2/promise").PoolConnection} [conn]
   */
  async function findById(id, conn = pool) {
    const [rows] = await conn.execute(
      `${MATERIAL_SELECT} WHERE m.id = ? AND m.deleted_at IS NULL LIMIT 1`,
      [id],
    );
    return materialRow(rows[0]);
  }

  return {
    findById,

    /** @param {Record<string, any>} data */
    async createFileObject(data) {
      const id = randomUUID();
      await pool.execute(
        `INSERT INTO file_objects
         (id, storage_key, original_filename, mime_type, byte_size, sha256, scan_status, quarantined, scan_detail, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          data.storageKey,
          data.originalFilename,
          data.mimeType,
          data.byteSize,
          data.sha256,
          data.scanStatus,
          data.quarantined ? 1 : 0,
          data.scanDetail ?? null,
          data.uploadedBy ?? null,
        ],
      );
      const [rows] = await pool.execute("SELECT * FROM file_objects WHERE id = ? LIMIT 1", [id]);
      return fileObjectRow(rows[0]);
    },

    /** @param {{ page: number, pageSize: number }} input */
    async listFileObjects({ page, pageSize }) {
      const limit = Math.max(1, Math.min(100, Number(pageSize) || 20));
      const offset = (Math.max(1, Number(page) || 1) - 1) * limit;
      const [rows] = await pool.execute(
        `SELECT * FROM file_objects ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      );
      const [[countRow]] = await pool.execute("SELECT COUNT(*) AS total FROM file_objects");
      return { data: rows.map(fileObjectRow), total: Number(countRow.total) };
    },

    /**
     * Atomically persist file_objects + materials + material_versions in one transaction.
     *
     * @param {{ material: Record<string, any>, fileObject: Record<string, any> }} input
     */
    async createMaterialWithVersion({ material, fileObject }) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const fileId = randomUUID();
        const materialId = randomUUID();
        const versionId = randomUUID();

        await conn.execute(
          `INSERT INTO file_objects
           (id, storage_key, original_filename, mime_type, byte_size, sha256, scan_status, quarantined, scan_detail, uploaded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            fileId,
            fileObject.storageKey,
            fileObject.originalFilename,
            fileObject.mimeType,
            fileObject.byteSize,
            fileObject.sha256,
            fileObject.scanStatus,
            fileObject.quarantined ? 1 : 0,
            fileObject.scanDetail ?? null,
            fileObject.uploadedBy ?? null,
          ],
        );

        await conn.execute(
          `INSERT INTO materials
           (id, title, description, institution_id, programme_id, year_id, semester_id, unit_id, shared_unit_code,
            category, access_level, status, review_status, uploader_role, indexing_status,
            lecture_date, current_version_id, created_by, published_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            materialId,
            material.title,
            material.description,
            material.institutionId,
            material.programmeId,
            material.yearId,
            material.semesterId,
            material.unitId,
            material.sharedUnitCode ?? null,
            material.category,
            material.accessLevel,
            material.status,
            material.reviewStatus ?? "APPROVED",
            material.uploaderRole ?? "ADMIN",
            material.indexingStatus ?? "NONE",
            material.lectureDate ?? null,
            versionId,
            material.createdBy ?? null,
            material.publishedAt ?? null,
          ],
        );

        await conn.execute(
          `INSERT INTO material_versions (id, material_id, file_object_id, version_number, uploaded_by)
           VALUES (?, ?, ?, 1, ?)`,
          [versionId, materialId, fileId, material.createdBy ?? null],
        );

        await conn.commit();
        return findById(materialId, conn);
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
    },

    /**
     * Atomically attach a replacement PDF version to an existing material.
     *
     * @param {{ materialId: string, fileObject: Record<string, any>, uploadedBy: string | null }} input
     */
    async replaceMaterialFile({ materialId, fileObject, uploadedBy }) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [[verRow]] = await conn.execute(
          "SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM material_versions WHERE material_id = ?",
          [materialId],
        );
        const nextVersion = Number(verRow.max_ver) + 1;
        const fileId = randomUUID();
        const versionId = randomUUID();

        await conn.execute(
          `INSERT INTO file_objects
           (id, storage_key, original_filename, mime_type, byte_size, sha256, scan_status, quarantined, scan_detail, uploaded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            fileId,
            fileObject.storageKey,
            fileObject.originalFilename,
            fileObject.mimeType,
            fileObject.byteSize,
            fileObject.sha256,
            fileObject.scanStatus,
            fileObject.quarantined ? 1 : 0,
            fileObject.scanDetail ?? null,
            uploadedBy,
          ],
        );

        await conn.execute(
          `INSERT INTO material_versions (id, material_id, file_object_id, version_number, uploaded_by)
           VALUES (?, ?, ?, ?, ?)`,
          [versionId, materialId, fileId, nextVersion, uploadedBy],
        );

        await conn.execute("UPDATE materials SET current_version_id = ? WHERE id = ?", [
          versionId,
          materialId,
        ]);

        await conn.commit();
        return findById(materialId, conn);
      } catch (error) {
        await conn.rollback();
        throw error;
      } finally {
        conn.release();
      }
    },

    /**
     * @param {Record<string, any>} filters
     */
    async list(filters = {}) {
      const { where, values } = buildMaterialFilters(filters);
      const limit = Math.max(1, Math.min(100, Number(filters.pageSize) || 50));
      const offset = (Math.max(1, Number(filters.page) || 1) - 1) * limit;
      const order = sortClause(filters.sort);

      const [rows] = await pool.execute(
        `${MATERIAL_SELECT} ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`,
        values,
      );
      const [[countRow]] = await pool.execute(
        `SELECT COUNT(*) AS total FROM materials m
         LEFT JOIN material_versions mv ON mv.id = m.current_version_id
         LEFT JOIN file_objects fo ON fo.id = mv.file_object_id
         ${where}`,
        values,
      );
      return { data: rows.map(materialRow), total: Number(countRow.total) };
    },

    /**
     * @param {string} id
     * @param {Record<string, any>} patch
     */
    async update(id, patch) {
      const sets = [];
      const values = [];
      for (const [key, column] of Object.entries(UPDATABLE)) {
        if (patch[key] !== undefined) {
          sets.push(`${column} = ?`);
          values.push(patch[key]);
        }
      }
      if (sets.length === 0) return findById(id);
      values.push(id);
      await pool.execute(
        `UPDATE materials SET ${sets.join(", ")} WHERE id = ? AND deleted_at IS NULL`,
        values,
      );
      return findById(id);
    },

    /** @param {string} id */
    async incrementDownloadCount(id) {
      await pool.execute(
        "UPDATE materials SET download_count = download_count + 1 WHERE id = ? AND deleted_at IS NULL",
        [id],
      );
    },

    async getOverview() {
      const [[counts]] = await pool.execute(
        `SELECT
           COUNT(*) AS total_materials,
           COUNT(DISTINCT unit_id) AS units_with_materials,
           SUM(CASE WHEN status = 'PUBLISHED' THEN 1 ELSE 0 END) AS published,
           SUM(CASE WHEN status = 'DRAFT' THEN 1 ELSE 0 END) AS drafts,
           SUM(CASE WHEN status = 'UNPUBLISHED' THEN 1 ELSE 0 END) AS unpublished,
           SUM(CASE WHEN status = 'ARCHIVED' THEN 1 ELSE 0 END) AS archived,
           COALESCE(SUM(download_count), 0) AS total_downloads
         FROM materials
         WHERE deleted_at IS NULL`,
      );
      const [[unitRow]] = await pool.execute("SELECT COUNT(*) AS total_units FROM units");
      const [recentRows] = await pool.execute(
        `${MATERIAL_SELECT} WHERE m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 5`,
      );
      return {
        totalMaterials: Number(counts.total_materials ?? 0),
        totalUnits: Number(unitRow.total_units ?? 0),
        unitsWithMaterials: Number(counts.units_with_materials ?? 0),
        published: Number(counts.published ?? 0),
        drafts: Number(counts.drafts ?? 0),
        unpublished: Number(counts.unpublished ?? 0),
        archived: Number(counts.archived ?? 0),
        totalDownloads: Number(counts.total_downloads ?? 0),
        recentUploads: recentRows.map(materialRow),
      };
    },

    // ---- saved materials -------------------------------------------------------------------
    /** @param {string} userId */
    async listSaved(userId) {
      const [rows] = await pool.execute(
        `SELECT s.material_id, s.saved_at
         FROM saved_materials s
         JOIN materials m ON m.id = s.material_id
         WHERE s.user_id = ? AND m.deleted_at IS NULL AND m.status = 'PUBLISHED'
         ORDER BY s.saved_at DESC`,
        [userId],
      );
      return rows.map((row) => ({
        materialId: row.material_id,
        savedAt: row.saved_at instanceof Date ? row.saved_at.toISOString() : row.saved_at,
      }));
    },

    /**
     * @param {string} userId
     * @param {string} materialId
     */
    async saveMaterial(userId, materialId) {
      await pool.execute(
        "INSERT IGNORE INTO saved_materials (user_id, material_id) VALUES (?, ?)",
        [userId, materialId],
      );
    },

    /**
     * @param {string} userId
     * @param {string} materialId
     */
    async removeSavedMaterial(userId, materialId) {
      await pool.execute("DELETE FROM saved_materials WHERE user_id = ? AND material_id = ?", [
        userId,
        materialId,
      ]);
    },

    // ---- entitlements ----------------------------------------------------------------------
    /**
     * Check whether a user currently holds an active, non-expired, non-revoked entitlement.
     *
     * @param {{ userId: string, materialId?: string | null, programmeId?: string | null, at?: Date }} input
     * @returns {Promise<boolean>}
     */
    async hasActiveEntitlement({ userId, materialId = null, programmeId = null, at = new Date() }) {
      const [rows] = await pool.execute(
        `SELECT id, scope, target_id FROM entitlements
         WHERE user_id = ?
           AND status = 'ACTIVE'
           AND revoked_at IS NULL
           AND starts_at <= ?
           AND (expires_at IS NULL OR expires_at > ?)`,
        [userId, at, at],
      );
      return rows.some((row) => {
        if (row.scope === "ALL_PREMIUM") return true;
        if (row.scope === "PROGRAMME" && programmeId && row.target_id === programmeId) return true;
        if (row.scope === "MATERIAL" && materialId && row.target_id === materialId) return true;
        return false;
      });
    },

    /** @param {{ userId?: string }} [filters] */
    async listEntitlements(filters = {}) {
      const [rows] = filters.userId
        ? await pool.execute(
            "SELECT * FROM entitlements WHERE user_id = ? ORDER BY created_at DESC",
            [filters.userId],
          )
        : await pool.execute("SELECT * FROM entitlements ORDER BY created_at DESC LIMIT 200");
      return rows.map(entitlementRow);
    },

    /** @param {Record<string, any>} data */
    async createEntitlement(data) {
      const id = randomUUID();
      await pool.execute(
        `INSERT INTO entitlements
         (id, user_id, scope, target_id, source, status, starts_at, expires_at, granted_by, note)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?)`,
        [
          id,
          data.userId,
          data.scope ?? "ALL_PREMIUM",
          data.targetId ?? null,
          data.source ?? "ADMIN_GRANT",
          data.startsAt ?? new Date(),
          data.expiresAt ?? null,
          data.grantedBy ?? null,
          data.note ?? null,
        ],
      );
      const [rows] = await pool.execute("SELECT * FROM entitlements WHERE id = ? LIMIT 1", [id]);
      return entitlementRow(rows[0]);
    },

    /**
     * @param {string} id
     * @param {Date} at
     */
    async revokeEntitlement(id, at = new Date()) {
      await pool.execute(
        "UPDATE entitlements SET status = 'REVOKED', revoked_at = ? WHERE id = ?",
        [at, id],
      );
      const [rows] = await pool.execute("SELECT * FROM entitlements WHERE id = ? LIMIT 1", [id]);
      return entitlementRow(rows[0]);
    },

    // ---- access events ---------------------------------------------------------------------
    /** @param {Record<string, any>} entry */
    async recordAccessEvent(entry) {
      await pool.execute(
        `INSERT INTO material_access_events
         (material_id, user_id, action, outcome, reason, ip_address, user_agent)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          entry.materialId,
          entry.userId ?? null,
          entry.action,
          entry.outcome,
          entry.reason ?? null,
          entry.ipAddress ?? null,
          entry.userAgent ?? null,
        ],
      );
    },

    /** @param {{ page: number, pageSize: number, materialId?: string }} input */
    async listAccessEvents({ page, pageSize, materialId }) {
      const limit = Math.max(1, Math.min(100, Number(pageSize) || 20));
      const offset = (Math.max(1, Number(page) || 1) - 1) * limit;
      const [rows] = materialId
        ? await pool.execute(
            `SELECT * FROM material_access_events WHERE material_id = ?
             ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
            [materialId],
          )
        : await pool.execute(
            `SELECT * FROM material_access_events ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
          );
      const [[countRow]] = materialId
        ? await pool.execute(
            "SELECT COUNT(*) AS total FROM material_access_events WHERE material_id = ?",
            [materialId],
          )
        : await pool.execute("SELECT COUNT(*) AS total FROM material_access_events");
      return { data: rows.map(accessEventRow), total: Number(countRow.total) };
    },
  };
}
