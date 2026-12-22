import { randomUUID } from "node:crypto";

import { badRequest, conflict, notFound } from "../utils/app-error.js";
import { sha256Hex } from "../utils/crypto.js";
import { hashPassword } from "../utils/password.js";
import { newOpaqueToken } from "../utils/tokens.js";
import { renderOnusEmail } from "../integrations/mail.js";

const RESET_TTL_MS = 24 * 60 * 60 * 1000;
const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "what",
  "did",
  "how",
  "can",
  "explain",
  "under",
  "kenya",
  "kenyan",
  "law",
  "rule",
  "case",
  "court",
  "state",
]);

/**
 * @param {string} question
 * @param {{ id: string, title: string, unitId: string, citation: string }} doc
 * @param {string} [keywordsCsv]
 */
function matchesIndexedDocument(question, doc, keywordsCsv = "") {
  const haystack = `${doc.id} ${doc.title} ${doc.citation}`.toLowerCase();
  const explicit = keywordsCsv
    .split(",")
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
  if (explicit.length > 0) {
    return explicit.some((k) => haystack.includes(k));
  }
  const tokens = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  return tokens.some((w) => haystack.includes(w));
}

/**
 * Admin Console business rules: corpus metadata registry, sync logs, answer flag
 * triage, grounded evaluation runs, user invitations, AI usage budgets, and
 * institutional licensing controls.
 *
 * @param {{
 *   repos: ReturnType<typeof import("../repositories/index.js").createRepositories>,
 *   config: import("../config/env.js").AppConfig,
 *   mailer?: { send: (message: { to: string, subject: string, text: string }) => Promise<unknown> },
 *   logger: import("pino").Logger,
 *   now?: () => Date
 * }} deps
 */
export function createAdminConsoleService({
  repos,
  config,
  mailer,
  logger,
  now = () => new Date(),
}) {
  const consoleRepo = repos.adminConsole;

  /**
   * @param {{ actor: any, action: string, targetType: string, targetId?: string | null, detail: string } & Record<string, any>} entry
   */
  async function audit(entry) {
    try {
      await repos.audit.record({
        actorId: entry.actor?.id ?? null,
        actorLabel: (entry.actor?.fullName || entry.actor?.email || "admin").slice(0, 160),
        action: entry.action.slice(0, 80),
        targetType: entry.targetType.slice(0, 60),
        targetId: entry.targetId ? String(entry.targetId).slice(0, 64) : null,
        detail: entry.detail.slice(0, 500),
        outcome: "SUCCESS",
        ipAddress: entry.ip ?? null,
        userAgent: entry.userAgent?.slice(0, 255) ?? null,
        requestId: entry.requestId ?? null,
      });
    } catch (error) {
      logger.warn({ err: error }, "Audit write failed");
    }
  }

  return {
    listDocuments() {
      return consoleRepo.listDocuments();
    },

    /**
     * @param {{ title: string, type: string, unitId: string, citation: string, courtOrBody: string, year: number, licenceNote: string, sourceUrl?: string }} input
     * @param {any} context
     */
    async addDocument(input, context) {
      const today = now().toISOString().slice(0, 10);
      const actorName = context.actor?.fullName || context.actor?.email || "Administrator";
      const created = await consoleRepo.createDocument(
        {
          id: randomUUID(),
          title: input.title,
          type: input.type,
          unitId: input.unitId,
          citation: input.citation,
          courtOrBody: input.courtOrBody,
          year: input.year,
          licenceNote: input.licenceNote,
          ...(input.sourceUrl ? { sourceUrl: input.sourceUrl } : {}),
          lastCheckedAt: today,
          status: "pending_review",
        },
        {
          actorId: context.actor?.id ?? null,
          actorName,
          changeSummary: "Added for review.",
        },
      );
      await audit({
        ...context,
        action: "document.add",
        targetType: "corpus_document",
        targetId: created.title,
        detail: `Added ${created.citation} for review.`,
      });
      return created;
    },

    /**
     * @param {string} id
     * @param {Record<string, any>} patch
     * @param {any} context
     */
    async updateDocument(id, patch, context) {
      const existing = await consoleRepo.findDocumentById(id);
      if (!existing) throw notFound("Document not found.");

      const updates = {};
      const changes = [];
      for (const field of [
        "title",
        "citation",
        "courtOrBody",
        "year",
        "unitId",
        "licenceNote",
        "sourceUrl",
      ]) {
        if (patch[field] !== undefined && patch[field] !== existing[field]) {
          updates[field] = patch[field];
          changes.push(`${field} changed`);
        }
      }

      if ("treatment" in patch && patch.treatment !== (existing.treatment ?? null)) {
        if (existing.type !== "case") {
          throw badRequest("Only cases carry a treatment.");
        }
        updates.treatment = patch.treatment ?? null;
        changes.push(`treatment set to ${patch.treatment ?? "none"}`);
      }

      if (patch.status && patch.status !== existing.status) {
        updates.status = patch.status;
        changes.push(`status set to ${patch.status.replace("_", " ")}`);
      }

      if (patch.markChecked) {
        updates.lastCheckedAt = now().toISOString().slice(0, 10);
        changes.push("re-checked against the source");
      }

      if (changes.length === 0) {
        return existing;
      }

      const actorName = context.actor?.fullName || context.actor?.email || "Administrator";
      const noteText = patch.note?.trim() ? `. Note: ${patch.note.trim()}` : "";
      const changeSummary = `${changes.join("; ")}${noteText}`;

      const updated = await consoleRepo.updateDocument(id, updates, {
        actorId: context.actor?.id ?? null,
        actorName,
        changeSummary,
      });

      if (updated) {
        if (updated.status === "indexed") {
          if (typeof repos.study?.upsertLegalSourceFromDocument === "function") {
            const treatmentChanged = "treatment" in updates;
            await repos.study
              .upsertLegalSourceFromDocument({
                ...updated,
                ...(treatmentChanged ? { treatmentNote: null } : {}),
              })
              .catch((err) =>
                logger.warn(
                  { err, documentId: updated.id },
                  "Failed to sync corpus_document into legal_sources",
                ),
              );
          }
        } else if (typeof repos.study?.deleteLegalSourceFromDocument === "function") {
          await repos.study.deleteLegalSourceFromDocument(updated.id).catch((err) =>
            logger.warn(
              { err, documentId: updated.id },
              "Failed to remove retired corpus_document from legal_sources",
            ),
          );
        }
      }

      await audit({
        ...context,
        action: "document.update",
        targetType: "corpus_document",
        targetId: updated.title,
        detail: changeSummary,
      });
      return updated;
    },

    /**
     * Delete a corpus document and remove its live legal source row.
     * @param {string} id
     * @param {any} context
     */
    async deleteDocument(id, context) {
      const existing = await consoleRepo.findDocumentById(id);
      if (!existing) throw notFound("Document not found.");
      await consoleRepo.deleteDocument(id);
      if (typeof repos.study?.deleteLegalSourceFromDocument === "function") {
        await repos.study.deleteLegalSourceFromDocument(id).catch((err) =>
          logger.warn(
            { err, documentId: id },
            "Failed to remove deleted corpus_document from legal_sources",
          ),
        );
      }
      await audit({
        ...context,
        action: "document.delete",
        targetType: "corpus_document",
        targetId: existing.title,
        detail: `Deleted ${existing.citation}.`,
      });
      return { ok: true };
    },

    listSyncLogs() {
      return consoleRepo.listSyncLogs();
    },

    listFlags() {
      return consoleRepo.listFlags();
    },

    listFlagAssignees() {
      return consoleRepo.listStaffAssignees();
    },

    /**
     * @param {string} id
     * @param {{ status: "open" | "resolved", reviewerNote: string, addToEval?: boolean, classification?: string, assigneeId?: string }} input
     * @param {any} context
     */
    async reviewFlag(id, input, context) {
      const existing = await consoleRepo.findFlagById(id);
      if (!existing) throw notFound("Flag not found.");

      const patch = {
        status: input.status,
        reviewerNote: input.reviewerNote.trim(),
        addToEval: Boolean(input.addToEval),
        resolvedAt: input.status === "resolved" ? now() : null,
        question: existing.question,
      };
      if (input.classification !== undefined) {
        patch.classification = input.classification;
      }
      if ("assigneeId" in input) {
        if (input.assigneeId) {
          const staff = await repos.users.findById(input.assigneeId);
          if (!staff || (staff.role !== "ADMIN" && staff.role !== "LECTURER")) {
            throw badRequest("Selected assignee must be a staff reviewer.");
          }
          patch.assigneeId = staff.id;
          patch.assigneeName = staff.fullName;
        } else {
          patch.assigneeId = null;
          patch.assigneeName = null;
        }
      }

      const updated = await consoleRepo.updateFlag(id, patch);
      const classLabel = input.classification
        ? ` as ${input.classification.replace("_", " ")}`
        : "";
      await audit({
        ...context,
        action: "flag.review",
        targetType: "flagged_answer",
        targetId: existing.question.slice(0, 64),
        detail: `${input.status === "resolved" ? "Resolved" : "Updated"}${classLabel}.`,
      });
      return updated;
    },

    async getLatestEval() {
      const latest = await consoleRepo.getLatestEvalRun();
      if (latest) return latest;
      return {
        ranAt: now().toISOString(),
        total: 0,
        passed: 0,
        passRate: 0,
        results: [],
      };
    },

    getEvalHistory() {
      return consoleRepo.listEvalHistory();
    },

    /** @param {any} context */
    async runEval(context) {
      const [cases, indexedDocs] = await Promise.all([
        consoleRepo.listActiveEvalCases(),
        consoleRepo.listIndexedDocuments(),
      ]);

      const results = cases.map((c) => {
        const matchedDoc = indexedDocs.find(
          (doc) =>
            doc.id === c.expected ||
            (doc.unitId === c.unitId && matchesIndexedDocument(c.question, doc, c.matchKeywords)),
        );

        let actual = "not_found";
        let passed = false;

        if (c.expected === "not_found") {
          const falsePositive = indexedDocs.find((doc) =>
            matchesIndexedDocument(c.question, doc, c.matchKeywords),
          );
          actual = falsePositive ? falsePositive.id : "not_found";
          passed = actual === "not_found";
        } else if (c.expected === "verified") {
          const verifiedMatch = indexedDocs.find((doc) =>
            matchesIndexedDocument(c.question, doc, c.matchKeywords),
          );
          actual = verifiedMatch ? "verified" : "not_found";
          passed = actual === "verified";
        } else {
          actual = matchedDoc ? matchedDoc.id : "not_found";
          passed = actual === c.expected;
        }

        return {
          id: c.id,
          question: c.question,
          unitId: c.unitId,
          expected: c.expected,
          actual,
          passed,
          origin: c.origin,
        };
      });

      const total = results.length;
      const passedCount = results.filter((r) => r.passed).length;
      const passRate = total ? Math.round((passedCount / total) * 1000) / 10 : 0;

      const saved = await consoleRepo.saveEvalRun({
        id: randomUUID(),
        ranAt: now(),
        triggeredById: context.actor?.id ?? null,
        total,
        passed: passedCount,
        passRate,
        results,
      });

      await audit({
        ...context,
        action: "eval.run",
        targetType: "eval_suite",
        targetId: "suite",
        detail: `Pass rate ${passRate}% (${passedCount}/${total}).`,
      });

      return saved;
    },

    /**
     * Invite a user via the Admin Console. Creates an ACTIVE account with a random
     * Argon2id password hash, links the relational institution, and sends a setup
     * reset link without returning any credentials.
     *
     * @param {{ name: string, email: string, role: "student" | "lecturer" | "admin", institution: string }} input
     * @param {any} context
     */
    async inviteUser(input, context) {
      const email = input.email.trim().toLowerCase();
      const existing = await repos.users.findByEmail(email);
      if (existing) {
        throw conflict("That email already has an account.");
      }

      const institution = await consoleRepo.findOrCreateInstitutionByName(input.institution ?? "");
      const dbRole = input.role.toUpperCase();
      const tempPasswordHash = await hashPassword(newOpaqueToken());

      let user = await repos.users.create({
        email,
        fullName: input.name.trim(),
        passwordHash: tempPasswordHash,
        role: dbRole,
        status: "ACTIVE",
        institutionId: institution?.id ?? null,
        studyLevel: null,
        language: "EN",
      });

      if (user.role !== dbRole) {
        user = await repos.users.update(user.id, { role: dbRole });
      }

      if (repos.resetTokens) {
        const token = newOpaqueToken();
        await repos.resetTokens.create({
          userId: user.id,
          tokenHash: sha256Hex(token),
          expiresAt: new Date(now().getTime() + RESET_TTL_MS),
        });
        if (mailer) {
          const rendered = renderOnusEmail({
            eyebrow: "WORKSPACE INVITATION",
            title: "You have been invited to Onus AI",
            intro: `An administrator created an Onus AI ${input.role} account for you.`,
            ctaLabel: "Set your password",
            ctaUrl: `${config.appOrigin}/reset-password?token=${token}`,
            note: "This setup link expires in 1 hour.",
          });
          await mailer
            .send({
              to: email,
              subject: "You have been invited to Onus AI",
              ...rendered,
            })
            .catch((err) => logger.warn({ err }, "Invitation email delivery failed"));
        }
      }

      const instLabel = institution?.name ?? "Unassigned";
      await audit({
        ...context,
        action: "user.invite",
        targetType: "user",
        targetId: user.id,
        detail: `Invited ${user.fullName} as ${input.role} (${instLabel}).`,
      });

      return {
        id: user.id,
        name: user.fullName,
        email: user.email,
        role: input.role,
        status: "active",
        institution: instLabel,
      };
    },

    getUsageSettings() {
      return consoleRepo.getUsageSettings();
    },

    /** @param {{ status?: string, q?: string }} [filters] */
    listPayments(filters) {
      return consoleRepo.listPayments(filters);
    },

    /**
     * @param {Record<string, number>} patch
     * @param {any} context
     */
    async updateUsageSettings(patch, context) {
      const current = await consoleRepo.getUsageSettings();
      const merged = { ...current, ...patch };
      if (merged.dailyBudgetKes < 100) {
        throw badRequest("The daily budget must be at least KES 100.");
      }
      if (merged.alertThresholdPct < 10 || merged.alertThresholdPct > 100) {
        throw badRequest("The alert threshold must be between 10% and 100%.");
      }
      if (merged.studentDailyLimit < 1 || merged.lecturerDailyLimit < 1) {
        throw badRequest("Daily limits must be at least 1.");
      }
      const next = await consoleRepo.updateUsageSettings(merged);
      await audit({
        ...context,
        action: "usage.settings",
        targetType: "usage_settings",
        targetId: "limits",
        detail: `Budget KES ${next.dailyBudgetKes}, alert at ${next.alertThresholdPct}%, limits ${next.studentDailyLimit}/${next.lecturerDailyLimit}.`,
      });
      return next;
    },

    async getUsage() {
      const [settings, daily, usersToday] = await Promise.all([
        consoleRepo.getUsageSettings(),
        consoleRepo.listDailyUsage(),
        consoleRepo.listUserRateLimitsToday(),
      ]);
      const totalQueries = daily.reduce((n, d) => n + d.queries, 0);
      const totalCached = daily.reduce((n, d) => n + d.cached, 0);
      const today = daily[daily.length - 1] ?? { queries: 0, cached: 0, spendKes: 0 };
      const spendTodayKes = today.spendKes;
      const budgetUsedPct = settings.dailyBudgetKes
        ? Math.round((spendTodayKes / settings.dailyBudgetKes) * 100)
        : 0;
      const cacheHitRate = totalQueries ? Math.round((totalCached / totalQueries) * 100) : 0;

      return {
        spendTodayKes,
        budgetUsedPct,
        daily: daily.map(({ date, queries, cached }) => ({ date, queries, cached })),
        cacheHitRate,
        estimatedSavingsKes: totalCached * 4,
        rateLimits: usersToday.map((u) => ({
          userId: u.userId,
          name: u.name,
          used: u.used,
          limit: u.role === "student" ? settings.studentDailyLimit : settings.lecturerDailyLimit,
        })),
      };
    },

    listInstitutions() {
      return consoleRepo.listInstitutions();
    },

    /**
     * @param {string} id
     * @param {{ plan?: string, status?: string, seatLimit?: number }} patch
     * @param {any} context
     */
    async updateInstitution(id, patch, context) {
      const inst = await consoleRepo.findInstitutionById(id);
      if (!inst) throw notFound("Institution not found.");
      const members = inst.students + inst.lecturers;
      if (patch.seatLimit !== undefined && patch.seatLimit < members) {
        throw badRequest(`The seat limit cannot be below current members (${members}).`);
      }
      const updated = await consoleRepo.updateInstitutionAccount(id, patch);
      await audit({
        ...context,
        action: "institution.update",
        targetType: "institution",
        targetId: updated.name,
        detail: `Plan ${updated.plan}, ${updated.status}, ${updated.seatLimit} seats.`,
      });
      return updated;
    },
  };
}
