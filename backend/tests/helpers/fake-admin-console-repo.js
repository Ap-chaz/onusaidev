import { randomUUID } from "node:crypto";

/**
 * In-memory Admin Console repository for Vitest/Supertest tests.
 * Shares `users` and `institutions` arrays from `createFakeRepos`.
 *
 * @param {{
 *   users: any[],
 *   institutions: any[],
 *   seed?: {
 *     corpusDocuments?: any[],
 *     syncLogs?: any[],
 *     flags?: any[],
 *     evalCases?: any[],
 *     evalRuns?: any[],
 *     dailyUsage?: any[],
 *     institutionAccounts?: Record<string, any>
 *   }
 * }} state
 */
export function createFakeAdminConsoleRepo({ users, institutions, seed = {} }) {
  const documents = new Map((seed.corpusDocuments ?? []).map((d) => [d.id, structuredClone(d)]));
  const syncLogs = structuredClone(seed.syncLogs ?? []);
  const flags = new Map((seed.flags ?? []).map((f) => [f.id, structuredClone(f)]));
  const evalCases = new Map((seed.evalCases ?? []).map((c) => [c.id, structuredClone(c)]));
  const evalRuns = structuredClone(seed.evalRuns ?? []);
  const dailyUsage = structuredClone(seed.dailyUsage ?? []);
  const userUsageToday = new Map();
  const institutionAccounts = new Map(
    Object.entries(seed.institutionAccounts ?? {}).map(([k, v]) => [k, { ...v }]),
  );

  let usageSettings = {
    dailyBudgetKes: 2500,
    alertThresholdPct: 80,
    studentDailyLimit: 20,
    lecturerDailyLimit: 100,
  };

  /** @param {string} id */
  function buildInstitution(id) {
    const inst = institutions.find((i) => i.id === id);
    if (!inst) return null;
    const acct = institutionAccounts.get(id) ?? {
      plan: "free",
      status: "active",
      seatLimit: 50,
      queries30d: 0,
      contact: "",
    };
    let students = 0;
    let lecturers = 0;
    for (const u of users) {
      if (u.institutionId === id && u.status !== "SUSPENDED") {
        if (u.role === "STUDENT") students += 1;
        if (u.role === "LECTURER") lecturers += 1;
      }
    }
    return {
      id: inst.id,
      name: inst.name,
      plan: acct.plan,
      status: acct.status,
      seatLimit: acct.seatLimit,
      students,
      lecturers,
      queries30d: acct.queries30d,
      contact: acct.contact,
    };
  }

  return {
    async listDocuments() {
      return [...documents.values()].map((d) => structuredClone(d));
    },

    async findDocumentById(id) {
      const doc = documents.get(id);
      return doc ? structuredClone(doc) : null;
    },

    async createDocument(doc, history) {
      const record = {
        ...doc,
        chunkCount: 0,
        history: [{ at: new Date().toISOString(), actor: history.actorName, change: history.changeSummary }],
      };
      documents.set(doc.id, record);
      return structuredClone(record);
    },

    async updateDocument(id, patch, history) {
      const doc = documents.get(id);
      if (!doc) return null;
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) {
          delete doc[k];
        } else {
          doc[k] = v;
        }
      }
      doc.history = [
        { at: new Date().toISOString(), actor: history.actorName, change: history.changeSummary },
        ...(doc.history ?? []),
      ];
      return structuredClone(doc);
    },

    async deleteDocument(id) {
      return documents.delete(id);
    },

    async listIndexedDocuments() {
      return [...documents.values()]
        .filter((d) => d.status === "indexed")
        .map((d) => ({
          id: d.id,
          title: d.title,
          type: d.type,
          unitId: d.unitId,
          citation: d.citation,
        }));
    },

    async listSyncLogs() {
      return structuredClone(syncLogs);
    },

    async listFlags() {
      return [...flags.values()].map((f) => structuredClone(f));
    },

    async findFlagById(id) {
      const f = flags.get(id);
      return f ? structuredClone(f) : null;
    },

    async listStaffAssignees() {
      return users
        .filter((u) => (u.role === "ADMIN" || u.role === "LECTURER") && u.status !== "SUSPENDED")
        .map((u) => ({ id: u.id, name: u.fullName, role: u.role.toLowerCase() }));
    },

    async updateFlag(id, patch) {
      const flag = flags.get(id);
      if (!flag) return null;
      flag.status = patch.status;
      flag.reviewerNote = patch.reviewerNote;
      if (patch.addToEval) {
        flag.addedToEval = true;
        evalCases.set(`flag-${id}`, {
          id: `flag-${id}`,
          question: patch.question,
          unitId: "contract",
          expected: "verified",
          matchKeywords: "",
          origin: "flag",
        });
      }
      if (patch.classification !== undefined) flag.classification = patch.classification;
      if ("assigneeId" in patch) {
        if (patch.assigneeId) {
          flag.assigneeId = patch.assigneeId;
          flag.assigneeName = patch.assigneeName;
        } else {
          delete flag.assigneeId;
          delete flag.assigneeName;
        }
      }
      if (patch.resolvedAt) {
        flag.resolvedAt = patch.resolvedAt.toISOString();
      } else {
        delete flag.resolvedAt;
      }
      return structuredClone(flag);
    },

    async getLatestEvalRun() {
      if (!evalRuns.length) return null;
      return structuredClone(evalRuns[evalRuns.length - 1]);
    },

    async listEvalHistory() {
      return evalRuns.slice(-20).map(({ ranAt, total, passed, passRate }) => ({
        ranAt,
        total,
        passed,
        passRate,
      }));
    },

    async listActiveEvalCases() {
      return [...evalCases.values()].map((c) => structuredClone(c));
    },

    async saveEvalRun(run) {
      const formatted = {
        ranAt: run.ranAt.toISOString(),
        total: run.total,
        passed: run.passed,
        passRate: run.passRate,
        results: structuredClone(run.results),
      };
      evalRuns.push(formatted);
      return structuredClone(formatted);
    },

    async getUsageSettings() {
      return { ...usageSettings };
    },

    async updateUsageSettings(patch) {
      usageSettings = { ...usageSettings, ...patch };
      return { ...usageSettings };
    },

    async listDailyUsage() {
      return structuredClone(dailyUsage);
    },

    async listUserRateLimitsToday() {
      return users
        .filter((u) => u.status !== "SUSPENDED")
        .map((u) => ({
          userId: u.id,
          name: u.fullName,
          role: u.role.toLowerCase(),
          used: userUsageToday.get(u.id) ?? 0,
        }));
    },

    async listInstitutions() {
      return institutions.map((i) => buildInstitution(i.id)).filter(Boolean);
    },

    async findInstitutionById(id) {
      return buildInstitution(id);
    },

    async findOrCreateInstitutionByName(name) {
      const trimmed = name.trim();
      if (!trimmed || trimmed.toLowerCase() === "unassigned") return null;
      const found = institutions.find((i) => i.name.toLowerCase() === trimmed.toLowerCase());
      if (found) return { id: found.id, name: found.name };
      const id = randomUUID();
      institutions.push({
        id,
        name: trimmed,
        slug: trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        country: "Kenya",
        createdAt: new Date(),
      });
      institutionAccounts.set(id, {
        plan: "free",
        status: "active",
        seatLimit: 50,
        queries30d: 0,
        contact: "",
      });
      return { id, name: trimmed };
    },

    async updateInstitutionAccount(institutionId, patch) {
      if (!institutions.some((i) => i.id === institutionId)) return null;
      const current = institutionAccounts.get(institutionId) ?? {
        plan: "free",
        status: "active",
        seatLimit: 50,
        queries30d: 0,
        contact: "",
      };
      institutionAccounts.set(institutionId, { ...current, ...patch });
      return buildInstitution(institutionId);
    },
  };
}
