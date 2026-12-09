import { badRequest, notFound } from "../lib/app-error.js";
import { toAuditDto, toUserDto } from "../lib/dto.js";

/**
 * Profile, data-rights and admin user management.
 *
 * @param {{
 *   db: any,
 *   logger: import("pino").Logger,
 *   now?: () => Date
 * }} deps
 */
export function createUserService({ db, logger, now = () => new Date() }) {
  /**
   * @param {Record<string, unknown>} entry
   */
  async function audit(entry) {
    try {
      await db.auditLog.create({
        data: {
          actorId: entry.actorId ?? null,
          actorLabel: String(entry.actorLabel ?? "unknown").slice(0, 160),
          action: String(entry.action).slice(0, 80),
          targetType: String(entry.targetType ?? "user").slice(0, 60),
          targetId: entry.targetId ?? null,
          detail: String(entry.detail ?? "").slice(0, 500),
          outcome: entry.outcome ?? "SUCCESS",
          ipAddress: entry.ip ?? null,
          userAgent: entry.userAgent?.slice(0, 255) ?? null,
          requestId: entry.requestId ?? null,
        },
      });
    } catch (error) {
      logger.warn({ err: error }, "Audit write failed");
    }
  }

  return {
    /**
     * @param {{ user: any, patch: Record<string, unknown> }} input
     * @param {{ ip?: string, userAgent?: string, requestId?: string }} context
     */
    async updateProfile({ user, patch }, context) {
      const data = {};
      if (patch.fullName !== undefined) data.fullName = String(patch.fullName).trim();
      if (patch.language !== undefined) data.language = patch.language;
      if (patch.lowDataMode !== undefined) data.lowDataMode = patch.lowDataMode;
      if (patch.studyLevel !== undefined) data.studyLevel = patch.studyLevel;

      if (Object.keys(data).length === 0) {
        throw badRequest("There is nothing to update.");
      }

      const updated = await db.user.update({ where: { id: user.id }, data });
      await audit({
        actorId: user.id,
        actorLabel: user.email,
        action: "me.update_profile",
        detail: `Updated ${Object.keys(data).join(", ")}`,
        ...context,
      });
      return { user: toUserDto(updated) };
    },

    /**
     * Everything this user owns, as JSON. Phase 3 covers the identity records; later phases add
     * study data as those tables are created.
     *
     * @param {{ user: any }} input
     */
    async exportData({ user }) {
      const [sessions, auditLogs] = await Promise.all([
        db.session.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
        db.auditLog.findMany({ where: { actorId: user.id }, orderBy: { createdAt: "desc" }, take: 500 }),
      ]);

      return {
        exportedAt: now().toISOString(),
        user: toUserDto(user),
        sessions: sessions.map((session) => ({
          id: session.id,
          createdAt: session.createdAt,
          lastUsedAt: session.lastUsedAt,
          expiresAt: session.expiresAt,
          revokedAt: session.revokedAt,
          ipAddress: session.ipAddress,
          userAgent: session.userAgent,
        })),
        auditLogs: auditLogs.map(toAuditDto),
      };
    },

    /**
     * Data-rights deletion. Phase 3 suspends the account and ends every session; physical
     * deletion waits for the retention rules in Phase 5.
     *
     * @param {{ user: any }} input
     * @param {{ ip?: string, userAgent?: string, requestId?: string }} context
     */
    async requestDeletion({ user }, context) {
      await db.user.update({ where: { id: user.id }, data: { status: "SUSPENDED" } });
      await db.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now() },
      });
      await audit({
        actorId: user.id,
        actorLabel: user.email,
        action: "me.deletion_request",
        detail: "Account suspended pending deletion review",
        ...context,
      });
      return { requested: true };
    },

    /**
     * @param {{ page: number, pageSize: number, role?: string, status?: string, q?: string }} input
     */
    async listUsers({ page, pageSize, role, status, q }) {
      /** @type {Record<string, any>} */
      const where = {};
      if (role) where.role = role;
      if (status) where.status = status;
      if (q) where.email = { contains: q };

      const [total, users] = await Promise.all([
        db.user.count({ where }),
        db.user.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ]);

      return {
        data: users.map(toUserDto),
        meta: { page, pageSize, total },
      };
    },

    /**
     * @param {{ actor: any, id: string, patch: { role?: string, status?: string } }} input
     * @param {{ ip?: string, userAgent?: string, requestId?: string }} context
     */
    async updateUser({ actor, id, patch }, context) {
      const target = await db.user.findUnique({ where: { id } });
      if (!target) throw notFound("This user was not found.");

      if (actor.id === target.id && patch.role && patch.role !== "ADMIN") {
        throw badRequest("You cannot remove your own administrator role.");
      }
      if (actor.id === target.id && patch.status === "SUSPENDED") {
        throw badRequest("You cannot suspend your own account.");
      }

      const updated = await db.user.update({ where: { id }, data: patch });

      // A suspend or role change must not leave usable sessions behind.
      if (patch.status === "SUSPENDED" || patch.role) {
        await db.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: now() },
        });
      }

      await audit({
        actorId: actor.id,
        actorLabel: actor.email,
        action: "admin.user_update",
        targetId: id,
        detail: `Set ${Object.keys(patch).join(", ")}`,
        ...context,
      });

      return { user: toUserDto(updated) };
    },

    /**
     * @param {{ page: number, pageSize: number, action?: string }} input
     */
    async listAudit({ page, pageSize, action }) {
      /** @type {Record<string, any>} */
      const where = {};
      if (action) where.action = action;

      const [total, entries] = await Promise.all([
        db.auditLog.count({ where }),
        db.auditLog.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ]);

      return {
        data: entries.map(toAuditDto),
        meta: { page, pageSize, total },
      };
    },
  };
}
