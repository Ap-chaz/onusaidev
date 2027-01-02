import { randomUUID } from "node:crypto";

import { nairobiUsageDate, nextNairobiMidnight, normalizePlanTier, resolvePlanDailyCredits } from "../../src/config/plans.js";
import { createFakeAdminConsoleRepo } from "./fake-admin-console-repo.js";
import { createFakeAiRepo } from "./fake-ai-repo.js";
import { createFakeBillingRepo } from "./fake-billing-repo.js";
import { createFakeConnectRepo } from "./fake-connect-repo.js";
import { createFakeLecturerRepo } from "./fake-lecturer-repo.js";
import { createFakeStudyRepo } from "./fake-study-repo.js";

/**
 * In-memory repositories for tests. They match the interfaces in `src/repositories/` so the
 * services, middleware and routes run without MySQL.
 *
 * @param {{ users?: any[] }} [seed]
 */
export function createFakeRepos(seed = {}) {
  const users = seed.users ?? [];
  const sessions = [];
  const resetTokens = [];
  const verifyTokens = [];
  const recoveryCodes = [];
  const auditLogs = [];
  const briefEndorsements = new Map(Object.entries(seed.briefEndorsements ?? {}));

  /** @param {any} user @param {Record<string, any>} patch */
  const applyPatch = (user, patch) => {
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) user[key] = value;
    }
    return user;
  };

  /** @param {any[]} rows @param {Record<string, any>} filters */
  const matches = (rows, filters) =>
    rows.filter(
      (row) =>
        (!filters.role || row.role === filters.role) &&
        (!filters.status || row.status === filters.status) &&
        (!filters.q || row.email.includes(filters.q) || row.email.includes(filters.q.toLowerCase())),
    );

  const usersRepo = {
    async findById(id) {
      return users.find((user) => user.id === id) ?? null;
    },
    async findByEmail(email) {
      return users.find((user) => user.email === email) ?? null;
    },
    async findByNormalizedEmail(normalizedEmail) {
      return users.find((user) => user.normalizedEmail === normalizedEmail) ?? null;
    },
    async findByPhoneNumber(phoneNumber) {
      return users.find((user) => user.phoneNumber === phoneNumber) ?? null;
    },
    async findByDeviceHash(deviceHash) {
      return users.find((user) => user.deviceHash === deviceHash) ?? null;
    },
    async create(data) {
      const user = {
        id: randomUUID(),
        role: "STUDENT",
        status: "PENDING",
        language: "EN",
        lowDataMode: false,
        subscriptionTier: "FREE",
        planTier: "free",
        planExpiresAt: null,
        dailyCreditsRemaining: 4,
        creditsResetAt: nextNairobiMidnight(),
        activeSessionToken: null,
        phoneNumber: null,
        normalizedEmail: null,
        deviceHash: null,
        freeCreditsEligible: true,
        institution: null,
        studyYear: null,
        isVerifiedStudent: false,
        studentIdProofUrl: null,
        bonusCredits: 0,
        emailVerifiedAt: null,
        lastLoginAt: null,
        passwordChangedAt: null,
        failedLoginCount: 0,
        lockedUntil: null,
        mfaEnabled: false,
        mfaSecret: null,
        institutionId: null,
        studyLevel: null,
        createdAt: new Date(),
        ...data,
      };
      users.push(user);
      return user;
    },
    async update(id, patch) {
      const user = users.find((candidate) => candidate.id === id);
      if (!user) throw new Error("User not found.");
      return applyPatch(user, patch);
    },
    async refreshCreditsAndPlan(user, at = new Date()) {
      if (!user) return null;
      const tier = normalizePlanTier(user.planTier ?? user.subscriptionTier);
      const expired =
        tier !== "free" &&
        user.planExpiresAt &&
        new Date(user.planExpiresAt).getTime() <= at.getTime();
      const needsReset =
        user.creditsResetAt && at.getTime() >= new Date(user.creditsResetAt).getTime();
      if (!expired && !needsReset) return user;
      const nextTier = expired ? "free" : tier;
      const nextAllowance = resolvePlanDailyCredits({ ...user, planTier: nextTier }) ?? 4;
      return applyPatch(user, {
        ...(expired ? { planTier: "free", subscriptionTier: "FREE", planExpiresAt: null } : {}),
        dailyCreditsRemaining: nextAllowance,
        creditsResetAt: nextNairobiMidnight(at),
      });
    },
    async deductCredits(userId, cost) {
      const user = users.find((u) => u.id === userId) ?? null;
      if (!user) return { ok: false, user: null };
      const daily = Number(user.dailyCreditsRemaining ?? 4);
      const bonus = Number(user.bonusCredits ?? 0);
      if (daily + bonus < cost) return { ok: false, user };
      const dailyUse = Math.min(daily, cost);
      const bonusUse = cost - dailyUse;
      user.dailyCreditsRemaining = daily - dailyUse;
      user.bonusCredits = bonus - bonusUse;
      return { ok: true, user, dailyUsed: dailyUse, bonusUsed: bonusUse };
    },
    async addBonusCredits(userId, amount) {
      const user = users.find((u) => u.id === userId) ?? null;
      if (!user) return null;
      user.bonusCredits = Number(user.bonusCredits ?? 0) + amount;
      return user;
    },
    async refundCredits(userId, { dailyUsed, bonusUsed }) {
      const user = users.find((u) => u.id === userId) ?? null;
      if (!user) return null;
      user.dailyCreditsRemaining = Number(user.dailyCreditsRemaining ?? 0) + dailyUsed;
      user.bonusCredits = Number(user.bonusCredits ?? 0) + bonusUsed;
      return user;
    },
    async list({ page, pageSize, ...filters }) {
      const rows = matches(users, filters);
      return rows.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize);
    },
    async count(filters = {}) {
      return matches(users, filters).length;
    },
  };

  const sessionsRepo = {
    async create(data) {
      const session = {
        id: randomUUID(),
        ipAddress: null,
        userAgent: null,
        createdAt: new Date(),
        lastUsedAt: new Date(),
        revokedAt: null,
        mfaVerifiedAt: null,
        ...data,
      };
      sessions.push(session);
      return session;
    },
    async findById(id) {
      return sessions.find((session) => session.id === id) ?? null;
    },
    async findByTokenHash(tokenHash) {
      return sessions.find((session) => session.tokenHash === tokenHash) ?? null;
    },
    async update(id, patch) {
      const session = sessions.find((candidate) => candidate.id === id);
      if (!session) throw new Error("Session not found.");
      return applyPatch(session, patch);
    },
    async revokeAllForUser(userId, at) {
      for (const session of sessions) {
        if (session.userId === userId && !session.revokedAt) session.revokedAt = at;
      }
    },
    async listForUser(userId) {
      return sessions.filter((session) => session.userId === userId);
    },
  };

  /** @param {any[]} rows */
  const tokenRepo = (rows) => ({
    async create(data) {
      const record = { id: randomUUID(), usedAt: null, createdAt: new Date(), ...data };
      rows.push(record);
      return record;
    },
    async findByHash(tokenHash) {
      return rows.find((record) => record.tokenHash === tokenHash) ?? null;
    },
    async markUsed(id, at) {
      const record = rows.find((candidate) => candidate.id === id);
      if (record) record.usedAt = at;
    },
  });

  const recoveryRepo = {
    async create(data) {
      const record = { id: randomUUID(), usedAt: null, createdAt: new Date(), ...data };
      recoveryCodes.push(record);
      return record;
    },
    async findByHash(codeHash) {
      return recoveryCodes.find((record) => record.codeHash === codeHash) ?? null;
    },
    async markUsed(id, at) {
      const record = recoveryCodes.find((candidate) => candidate.id === id);
      if (record) record.usedAt = at;
    },
    async deleteForUser(userId) {
      for (let index = recoveryCodes.length - 1; index >= 0; index -= 1) {
        if (recoveryCodes[index].userId === userId) recoveryCodes.splice(index, 1);
      }
    },
  };

  const auditRepo = {
    async record(entry) {
      auditLogs.push({ id: auditLogs.length + 1, createdAt: new Date(), ...entry });
    },
    async list({ page, pageSize, action }) {
      const rows = action ? auditLogs.filter((row) => row.action === action) : auditLogs;
      const newestFirst = [...rows].reverse();
      return newestFirst.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize);
    },
    async count(filters = {}) {
      return filters.action ? auditLogs.filter((row) => row.action === filters.action).length : auditLogs.length;
    },
    async listForActor(actorId, limit = 500) {
      return auditLogs.filter((row) => row.actorId === actorId).slice(-limit).reverse();
    },
  };

  const institutions = [];
  const programmes = [];
  const years = [];
  const semesters = [];
  const units = [];
  const byId = (rows, id) => rows.find((row) => row.id === id) ?? null;

  const academicRepo = {
    async listInstitutions() {
      return [...institutions].sort((a, b) => a.name.localeCompare(b.name));
    },
    async findInstitution(id) {
      return byId(institutions, id);
    },
    async createInstitution(data) {
      if (institutions.some((row) => row.slug === data.slug)) {
        const error = new Error("Duplicate entry");
        error.code = "ER_DUP_ENTRY";
        throw error;
      }
      const row = { id: randomUUID(), country: "Kenya", createdAt: new Date(), ...data };
      institutions.push(row);
      return row;
    },
    async listProgrammes(institutionId) {
      return institutionId
        ? programmes.filter((row) => row.institutionId === institutionId)
        : [...programmes];
    },
    async findProgramme(id) {
      return byId(programmes, id);
    },
    async createProgramme(data) {
      if (programmes.some((row) => row.institutionId === data.institutionId && row.slug === data.slug)) {
        const error = new Error("Duplicate entry");
        error.code = "ER_DUP_ENTRY";
        throw error;
      }
      const row = { id: randomUUID(), awardLevel: null, createdAt: new Date(), ...data };
      programmes.push(row);
      return row;
    },
    async listYears(programmeId) {
      return years
        .filter((row) => !programmeId || row.programmeId === programmeId)
        .sort((a, b) => a.yearNumber - b.yearNumber);
    },
    async findYear(id) {
      return byId(years, id);
    },
    async createYear(data) {
      const row = { id: randomUUID(), createdAt: new Date(), ...data };
      years.push(row);
      return row;
    },
    async listSemesters(yearId) {
      return semesters
        .filter((row) => !yearId || row.yearId === yearId)
        .sort((a, b) => a.semesterNumber - b.semesterNumber);
    },
    async findSemester(id) {
      return byId(semesters, id);
    },
    async createSemester(data) {
      const row = { id: randomUUID(), createdAt: new Date(), ...data };
      semesters.push(row);
      return row;
    },
    async listUnits(semesterId) {
      return units
        .filter((row) => !semesterId || row.semesterId === semesterId)
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((row) => {
          const semester = semesters.find((candidate) => candidate.id === row.semesterId);
          const year = semester ? years.find((candidate) => candidate.id === semester.yearId) : null;
          return {
            ...row,
            semesterId: row.semesterId,
            yearId: year?.id ?? null,
            programmeId: year?.programmeId ?? null,
          };
        });
    },
    async findUnit(id) {
      const row = byId(units, id);
      if (!row) return null;
      const semester = semesters.find((candidate) => candidate.id === row.semesterId);
      const year = semester ? years.find((candidate) => candidate.id === semester.yearId) : null;
      const programme = year ? programmes.find((candidate) => candidate.id === year.programmeId) : null;
      return {
        ...row,
        semesterId: row.semesterId,
        yearId: year?.id ?? null,
        programmeId: year?.programmeId ?? null,
        institutionId: programme?.institutionId ?? null,
      };
    },
    async createUnit(data) {
      const row = { id: randomUUID(), description: null, createdAt: new Date(), ...data };
      units.push(row);
      return academicRepo.findUnit(row.id);
    },
  };

  const fileObjects = [];
  const materials = [];
  const materialVersions = [];
  const savedMaterials = [];
  const entitlements = [];
  const accessEvents = [];

  const hydrateMaterial = (m) => {
    if (!m || m.deletedAt) return null;
    const version = materialVersions.find((v) => v.id === m.currentVersionId) ?? null;
    const fileObj = version ? fileObjects.find((f) => f.id === version.fileObjectId) ?? null : null;
    return {
      ...m,
      versionNumber: version?.versionNumber ?? 1,
      fileObjectId: fileObj?.id ?? null,
      storageKey: fileObj?.storageKey ?? null,
      fileName: fileObj?.originalFilename ?? null,
      fileSizeBytes: fileObj?.byteSize ?? 0,
      fileMimeType: fileObj?.mimeType ?? "application/pdf",
      scanStatus: fileObj?.scanStatus ?? null,
    };
  };

  const materialRepo = {
    async findById(id) {
      return hydrateMaterial(materials.find((m) => m.id === id) ?? null);
    },
    async createFileObject(data) {
      const row = { id: randomUUID(), createdAt: new Date(), ...data };
      fileObjects.push(row);
      return row;
    },
    async listFileObjects({ page, pageSize }) {
      const sorted = [...fileObjects].reverse();
      return {
        data: sorted.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize),
        total: sorted.length,
      };
    },
    async createMaterialWithVersion({ material, fileObject }) {
      const fileObj = { id: randomUUID(), createdAt: new Date(), ...fileObject };
      fileObjects.push(fileObj);
      const materialId = randomUUID();
      const versionId = randomUUID();
      const now = new Date();
      const mat = {
        id: materialId,
        downloadCount: 0,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
        currentVersionId: versionId,
        ...material,
      };
      materials.push(mat);
      materialVersions.push({
        id: versionId,
        materialId,
        fileObjectId: fileObj.id,
        versionNumber: 1,
        uploadedBy: material.createdBy ?? null,
        createdAt: now,
      });
      return hydrateMaterial(mat);
    },
    async replaceMaterialFile({ materialId, fileObject, uploadedBy }) {
      const mat = materials.find((m) => m.id === materialId && !m.deletedAt);
      if (!mat) return null;
      const maxVer = materialVersions
        .filter((v) => v.materialId === materialId)
        .reduce((max, v) => Math.max(max, v.versionNumber), 0);
      const fileObj = { id: randomUUID(), createdAt: new Date(), ...fileObject };
      fileObjects.push(fileObj);
      const versionId = randomUUID();
      materialVersions.push({
        id: versionId,
        materialId,
        fileObjectId: fileObj.id,
        versionNumber: maxVer + 1,
        uploadedBy,
        createdAt: new Date(),
      });
      mat.currentVersionId = versionId;
      mat.updatedAt = new Date();
      return hydrateMaterial(mat);
    },
    async list(filters = {}) {
      let rows = materials.map(hydrateMaterial).filter(Boolean);
      if (filters.publishedOnly) {
        rows = rows.filter(
          (m) => m.status === "PUBLISHED" && (m.reviewStatus ?? "APPROVED") === "APPROVED",
        );
      } else if (filters.status) {
        rows = rows.filter((m) => m.status === String(filters.status).toUpperCase());
      }
      if (filters.reviewStatus) {
        rows = rows.filter(
          (m) => String(m.reviewStatus ?? "APPROVED") === String(filters.reviewStatus).toUpperCase(),
        );
      }
      if (filters.uploaderRole) {
        rows = rows.filter(
          (m) => String(m.uploaderRole ?? "ADMIN") === String(filters.uploaderRole).toUpperCase(),
        );
      }
      if (filters.createdBy) rows = rows.filter((m) => m.createdBy === filters.createdBy);
      if (filters.institutionId) rows = rows.filter((m) => m.institutionId === filters.institutionId);
      if (filters.programmeId) rows = rows.filter((m) => m.programmeId === filters.programmeId);
      if (filters.yearId) rows = rows.filter((m) => m.yearId === filters.yearId);
      if (filters.semesterId) rows = rows.filter((m) => m.semesterId === filters.semesterId);
      if (filters.unitId) rows = rows.filter((m) => m.unitId === filters.unitId);
      if (filters.category) rows = rows.filter((m) => m.category === filters.category);
      if (filters.access) rows = rows.filter((m) => m.accessLevel === String(filters.access).toUpperCase());
      if (filters.q) {
        const q = String(filters.q).toLowerCase();
        rows = rows.filter(
          (m) =>
            m.title.toLowerCase().includes(q) ||
            m.description.toLowerCase().includes(q) ||
            (m.fileName ?? "").toLowerCase().includes(q),
        );
      }
      rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const page = Number(filters.page) || 1;
      const pageSize = Number(filters.pageSize) || 50;
      return {
        data: rows.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize),
        total: rows.length,
      };
    },
    async update(id, patch) {
      const mat = materials.find((m) => m.id === id && !m.deletedAt);
      if (!mat) return null;
      applyPatch(mat, patch);
      mat.updatedAt = new Date();
      return hydrateMaterial(mat);
    },
    async incrementDownloadCount(id) {
      const mat = materials.find((m) => m.id === id && !m.deletedAt);
      if (mat) mat.downloadCount += 1;
    },
    async getOverview() {
      const active = materials.map(hydrateMaterial).filter(Boolean);
      return {
        totalMaterials: active.length,
        totalUnits: units.length,
        unitsWithMaterials: new Set(active.map((m) => m.unitId)).size,
        published: active.filter((m) => m.status === "PUBLISHED").length,
        drafts: active.filter((m) => m.status === "DRAFT").length,
        unpublished: active.filter((m) => m.status === "UNPUBLISHED").length,
        archived: active.filter((m) => m.status === "ARCHIVED").length,
        totalDownloads: active.reduce((sum, m) => sum + m.downloadCount, 0),
        recentUploads: [...active].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5),
      };
    },
    async listSaved(userId) {
      return savedMaterials
        .filter((s) => {
          if (s.userId !== userId) return false;
          const mat = materials.find((m) => m.id === s.materialId);
          return Boolean(mat && !mat.deletedAt && mat.status === "PUBLISHED");
        })
        .map((s) => ({ materialId: s.materialId, savedAt: s.savedAt.toISOString() }));
    },
    async saveMaterial(userId, materialId) {
      if (!savedMaterials.some((s) => s.userId === userId && s.materialId === materialId)) {
        savedMaterials.unshift({ userId, materialId, savedAt: new Date() });
      }
    },
    async removeSavedMaterial(userId, materialId) {
      for (let i = savedMaterials.length - 1; i >= 0; i -= 1) {
        if (savedMaterials[i].userId === userId && savedMaterials[i].materialId === materialId) {
          savedMaterials.splice(i, 1);
        }
      }
    },
    async hasActiveEntitlement({ userId, materialId = null, programmeId = null, at = new Date() }) {
      return entitlements.some(
        (e) =>
          e.userId === userId &&
          e.status === "ACTIVE" &&
          !e.revokedAt &&
          e.startsAt <= at &&
          (!e.expiresAt || e.expiresAt > at) &&
          (e.scope === "ALL_PREMIUM" ||
            (e.scope === "PROGRAMME" && programmeId && e.targetId === programmeId) ||
            (e.scope === "MATERIAL" && materialId && e.targetId === materialId)),
      );
    },
    async listEntitlements(filters = {}) {
      return filters.userId
        ? entitlements.filter((e) => e.userId === filters.userId)
        : [...entitlements];
    },
    async createEntitlement(data) {
      const row = {
        id: randomUUID(),
        status: "ACTIVE",
        revokedAt: null,
        startsAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      };
      entitlements.unshift(row);
      return row;
    },
    async revokeEntitlement(id, at = new Date()) {
      const row = entitlements.find((e) => e.id === id);
      if (!row) return null;
      row.status = "REVOKED";
      row.revokedAt = at;
      row.updatedAt = at;
      return row;
    },
    async recordAccessEvent(entry) {
      accessEvents.push({ id: String(accessEvents.length + 1), createdAt: new Date(), ...entry });
    },
    async listAccessEvents({ page, pageSize, materialId }) {
      const rows = (materialId
        ? accessEvents.filter((e) => e.materialId === materialId)
        : accessEvents
      )
        .slice()
        .reverse();
      return {
        data: rows.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize),
        total: rows.length,
      };
    },
  };

  const studyRepo = createFakeStudyRepo({ users, briefEndorsements, seed });
  const aiRepo = createFakeAiRepo({ flags: seed.flags });
  const connectRepo = createFakeConnectRepo({ users, institutions, study: studyRepo, ai: aiRepo, seed });

  return {
    users: usersRepo,
    sessions: sessionsRepo,
    resetTokens: tokenRepo(resetTokens),
    verifyTokens: tokenRepo(verifyTokens),
    recoveryCodes: recoveryRepo,
    audit: auditRepo,
    academic: academicRepo,
    materials: materialRepo,
    adminConsole: createFakeAdminConsoleRepo({ users, institutions, seed }),
    study: studyRepo,
    lecturer: createFakeLecturerRepo({
      briefEndorsements,
      seed,
      resolveMaterial: (id) => materials.find((m) => m.id === id) ?? null,
      resolveUnit: (id) => units.find((u) => u.id === id) ?? null,
    }),
    ai: aiRepo,
    billing: createFakeBillingRepo(users),
    connect: connectRepo,
    platformUsage: (() => {
      const rows = new Map();
      const getOrCreate = (dateStr) => {
        if (!rows.has(dateStr)) {
          rows.set(dateStr, { usageDate: dateStr, externalAiCalls: 0, cachedHits: 0 });
        }
        return rows.get(dateStr);
      };
      return {
        async getToday(at = new Date()) {
          return { ...getOrCreate(nairobiUsageDate(at)) };
        },
        async incrementExternalCalls(count = 1, at = new Date()) {
          const r = getOrCreate(nairobiUsageDate(at));
          r.externalAiCalls += count;
          return { ...r };
        },
        async incrementCachedHits(count = 1, at = new Date()) {
          const r = getOrCreate(nairobiUsageDate(at));
          r.cachedHits += count;
          return { ...r };
        },
      };
    })(),

    /** @internal reach in tests */
    _tables: {
      users,
      sessions,
      resetTokens,
      verifyTokens,
      recoveryCodes,
      auditLogs,
      institutions,
      programmes,
      years,
      semesters,
      units,
      fileObjects,
      materials,
      materialVersions,
      savedMaterials,
      entitlements,
      accessEvents,
    },
  };
}
