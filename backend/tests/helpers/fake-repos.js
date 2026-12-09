import { randomUUID } from "node:crypto";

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
    async create(data) {
      const user = {
        id: randomUUID(),
        role: "STUDENT",
        status: "PENDING",
        language: "EN",
        lowDataMode: false,
        subscriptionTier: "FREE",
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
      return byId(units, id);
    },
    async createUnit(data) {
      const row = { id: randomUUID(), description: null, createdAt: new Date(), ...data };
      units.push(row);
      return row;
    },
  };

  return {
    users: usersRepo,
    sessions: sessionsRepo,
    resetTokens: tokenRepo(resetTokens),
    verifyTokens: tokenRepo(verifyTokens),
    recoveryCodes: recoveryRepo,
    audit: auditRepo,
    academic: academicRepo,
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
    },
  };
}
