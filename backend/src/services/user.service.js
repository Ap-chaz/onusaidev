import { badRequest, notFound } from "../utils/app-error.js";
import { toAuditDto, toUserDto } from "../utils/dto.js";

/**
 * Profile, data-rights and admin user management.
 *
 * @param {{
 *   repos: ReturnType<typeof import("../repositories/index.js").createRepositories>,
 *   logger: import("pino").Logger,
 *   now?: () => Date
 * }} deps
 */
export function createUserService({ repos, logger, now = () => new Date() }) {
  /**
   * @param {Record<string, unknown>} entry
   */
  async function audit(entry) {
    try {
      await repos.audit.record({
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

      const updated = await repos.users.update(user.id, data);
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
      const [sessions, auditLogs, savedLib, flashcards, chats, connect] = await Promise.all([
        repos.sessions.listForUser(user.id),
        repos.audit.listForActor(user.id, 500),
        repos.study ? repos.study.getSavedLibrary(user.id) : Promise.resolve(null),
        repos.study ? repos.study.listFlashcards(user.id) : Promise.resolve([]),
        repos.ai ? repos.ai.listChats(user.id) : Promise.resolve([]),
        repos.connect?.exportUserData ? repos.connect.exportUserData(user.id) : Promise.resolve(null),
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
        notes: savedLib?.notes ?? [],
        bookmarks: (savedLib?.bookmarks ?? []).map((b) => b.id),
        flashcards: flashcards ?? [],
        chats: chats ?? [],
        ...(connect ? { connect } : {}),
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
      await repos.users.update(user.id, { status: "SUSPENDED" });
      await repos.sessions.revokeAllForUser(user.id, now());
      if (repos.connect?.anonymizeUserOnDelete) {
        await repos.connect.anonymizeUserOnDelete(user.id);
      }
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
      const filters = { role, status, q };
      const [total, users] = await Promise.all([
        repos.users.count(filters),
        repos.users.list({ page, pageSize, ...filters }),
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
      const target = await repos.users.findById(id);
      if (!target) throw notFound("This user was not found.");

      if (actor.id === target.id && patch.role && patch.role !== "ADMIN") {
        throw badRequest("You cannot remove your own administrator role.");
      }
      if (actor.id === target.id && patch.status === "SUSPENDED") {
        throw badRequest("You cannot suspend your own account.");
      }

      const updated = await repos.users.update(id, patch);

      // A suspend or role change must not leave usable sessions behind.
      if (patch.status === "SUSPENDED" || patch.role) {
        await repos.sessions.revokeAllForUser(id, now());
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
      const [total, entries] = await Promise.all([
        repos.audit.count({ action }),
        repos.audit.list({ page, pageSize, action }),
      ]);

      return {
        data: entries.map(toAuditDto),
        meta: { page, pageSize, total },
      };
    },
  };
}
