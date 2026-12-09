import { randomUUID } from "node:crypto";

/**
 * Minimal in-memory stand-in for the Prisma client. It supports only the calls the Phase 3
 * services make, so auth and permission tests run without MySQL.
 *
 * @param {{ users?: any[] }} [seed]
 */
export function createFakeDb(seed = {}) {
  /** @type {any[]} */
  const users = seed.users ?? [];
  /** @type {any[]} */
  const sessions = [];
  const resetTokens = [];
  const verifyTokens = [];
  const recoveryCodes = [];
  const auditLogs = [];

  const match = (row, where = {}) =>
    Object.entries(where).every(([key, value]) => {
      if (key === "userId" && value && typeof value === "object" && "not" in value) {
        return true;
      }
      return row[key] === value;
    });

  /**
   * @param {any[]} rows
   * @param {Record<string, any>} [defaults] schema defaults the real database would apply
   */
  const table = (rows, defaults = {}) => ({
    async create({ data }) {
      const row = { id: randomUUID(), createdAt: new Date(), ...defaults, ...data };
      rows.push(row);
      return row;
    },
    async findUnique({ where, include }) {
      const row = rows.find((candidate) => match(candidate, where));
      if (!row) return null;
      if (include?.user) {
        return { ...row, user: users.find((user) => user.id === row.userId) ?? null };
      }
      return row;
    },
    async findFirst({ where, include }) {
      const row = rows.find((candidate) => match(candidate, where));
      if (!row) return null;
      if (include?.user) {
        return { ...row, user: users.find((user) => user.id === row.userId) ?? null };
      }
      return row;
    },
    async findMany({ where, orderBy, skip = 0, take } = {}) {
      let rowsFound = rows.filter((row) => match(row, where));
      if (orderBy?.createdAt) {
        rowsFound = [...rowsFound].sort((a, b) =>
          orderBy.createdAt === "desc"
            ? b.createdAt.getTime() - a.createdAt.getTime()
            : a.createdAt.getTime() - b.createdAt.getTime(),
        );
      }
      return take === undefined ? rowsFound.slice(skip) : rowsFound.slice(skip, skip + take);
    },
    async count({ where } = {}) {
      return rows.filter((row) => match(row, where)).length;
    },
    async update({ where, data }) {
      const index = rows.findIndex((row) => match(row, where));
      if (index === -1) throw new Error("Record not found.");
      rows[index] = { ...rows[index], ...data };
      return rows[index];
    },
    async updateMany({ where, data }) {
      let count = 0;
      for (let index = 0; index < rows.length; index += 1) {
        if (match(rows[index], where)) {
          rows[index] = { ...rows[index], ...data };
          count += 1;
        }
      }
      return { count };
    },
    async deleteMany({ where } = {}) {
      let count = 0;
      for (let index = rows.length - 1; index >= 0; index -= 1) {
        if (match(rows[index], where)) {
          rows.splice(index, 1);
          count += 1;
        }
      }
      return { count };
    },
  });

  const userDefaults = {
    role: "STUDENT",
    status: "PENDING",
    country: null,
    institutionId: null,
    studyLevel: null,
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
  };

  const sessionDefaults = {
    ipAddress: null,
    userAgent: null,
    lastUsedAt: new Date(),
    revokedAt: null,
    mfaVerifiedAt: null,
  };

  return {
    user: table(users, userDefaults),
    session: table(sessions, sessionDefaults),
    passwordResetToken: table(resetTokens),
    emailVerificationToken: table(verifyTokens),
    mfaRecoveryCode: table(recoveryCodes),
    auditLog: table(auditLogs),
    /** @internal reach in tests */
    _tables: { users, sessions, resetTokens, verifyTokens, recoveryCodes, auditLogs },
  };
}
