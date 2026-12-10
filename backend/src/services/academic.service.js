import { conflict, notFound } from "../utils/app-error.js";

/** MySQL duplicate key. */
const DUPLICATE = "ER_DUP_ENTRY";

/**
 * @param {unknown} error
 * @param {string} message
 */
function translateDuplicate(error, message) {
  if (typeof error === "object" && error !== null && "code" in error && error.code === DUPLICATE) {
    return conflict(message);
  }
  return error;
}

/**
 * Academic hierarchy rules. Reads are open to any signed-in user; writes are admin-only at the
 * route layer, and are audited here.
 *
 * @param {{
 *   repos: ReturnType<typeof import("../repositories/index.js").createRepositories>,
 *   logger: import("pino").Logger
 * }} deps
 */
export function createAcademicService({ repos, logger }) {
  /**
   * @param {{ actor: any, action: string, targetType: string, targetId: string, detail: string } & Record<string, any>} entry
   */
  async function audit(entry) {
    try {
      await repos.audit.record({
        actorId: entry.actor?.id ?? null,
        actorLabel: entry.actor?.email ?? "unknown",
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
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
    listInstitutions() {
      return repos.academic.listInstitutions();
    },

    listProgrammes(institutionId) {
      return repos.academic.listProgrammes(institutionId);
    },

    listYears(programmeId) {
      return repos.academic.listYears(programmeId);
    },

    listSemesters(yearId) {
      return repos.academic.listSemesters(yearId);
    },

    listUnits(semesterId) {
      return repos.academic.listUnits(semesterId);
    },

    /** @param {string} id */
    async getUnit(id) {
      const unit = await repos.academic.findUnit(id);
      if (!unit) throw notFound("This unit was not found.");
      return unit;
    },

    /**
     * @param {{ name: string, slug: string, country?: string }} input
     * @param {{ actor: any, ip?: string, userAgent?: string, requestId?: string }} context
     */
    async createInstitution(input, context) {
      try {
        const institution = await repos.academic.createInstitution({
          name: input.name.trim(),
          slug: input.slug.trim().toLowerCase(),
          country: input.country ?? "Kenya",
        });
        await audit({
          actor: context.actor,
          action: "library.institution_create",
          targetType: "institution",
          targetId: institution.id,
          detail: `Created institution ${institution.slug}`,
          ...context,
        });
        return institution;
      } catch (error) {
        throw translateDuplicate(error, "An institution with this slug already exists.");
      }
    },

    /**
     * @param {{ institutionId: string, name: string, slug: string, awardLevel?: string | null }} input
     * @param {{ actor: any, ip?: string, userAgent?: string, requestId?: string }} context
     */
    async createProgramme(input, context) {
      const institution = await repos.academic.findInstitution(input.institutionId);
      if (!institution) throw notFound("This institution was not found.");

      try {
        const programme = await repos.academic.createProgramme({
          institutionId: input.institutionId,
          name: input.name.trim(),
          slug: input.slug.trim().toLowerCase(),
          awardLevel: input.awardLevel ?? null,
        });
        await audit({
          actor: context.actor,
          action: "library.programme_create",
          targetType: "programme",
          targetId: programme.id,
          detail: `Created programme ${programme.slug}`,
          ...context,
        });
        return programme;
      } catch (error) {
        throw translateDuplicate(error, "This programme already exists for the institution.");
      }
    },

    /**
     * @param {{ programmeId: string, yearNumber: number }} input
     * @param {{ actor: any, ip?: string, userAgent?: string, requestId?: string }} context
     */
    async createYear(input, context) {
      const programme = await repos.academic.findProgramme(input.programmeId);
      if (!programme) throw notFound("This programme was not found.");

      try {
        const year = await repos.academic.createYear({
          programmeId: input.programmeId,
          yearNumber: input.yearNumber,
        });
        await audit({
          actor: context.actor,
          action: "library.year_create",
          targetType: "academic_year",
          targetId: year.id,
          detail: `Created year ${year.yearNumber}`,
          ...context,
        });
        return year;
      } catch (error) {
        throw translateDuplicate(error, "This year already exists for the programme.");
      }
    },

    /**
     * @param {{ yearId: string, semesterNumber: number }} input
     * @param {{ actor: any, ip?: string, userAgent?: string, requestId?: string }} context
     */
    async createSemester(input, context) {
      const year = await repos.academic.findYear(input.yearId);
      if (!year) throw notFound("This academic year was not found.");

      try {
        const semester = await repos.academic.createSemester({
          yearId: input.yearId,
          semesterNumber: input.semesterNumber,
        });
        await audit({
          actor: context.actor,
          action: "library.semester_create",
          targetType: "semester",
          targetId: semester.id,
          detail: `Created semester ${semester.semesterNumber}`,
          ...context,
        });
        return semester;
      } catch (error) {
        throw translateDuplicate(error, "This semester already exists for the year.");
      }
    },

    /**
     * @param {{ semesterId: string, code: string, title: string, description?: string | null }} input
     * @param {{ actor: any, ip?: string, userAgent?: string, requestId?: string }} context
     */
    async createUnit(input, context) {
      const semester = await repos.academic.findSemester(input.semesterId);
      if (!semester) throw notFound("This semester was not found.");

      try {
        const unit = await repos.academic.createUnit({
          semesterId: input.semesterId,
          code: input.code.trim().toUpperCase(),
          title: input.title.trim(),
          description: input.description ?? null,
        });
        await audit({
          actor: context.actor,
          action: "library.unit_create",
          targetType: "unit",
          targetId: unit.id,
          detail: `Created unit ${unit.code}`,
          ...context,
        });
        return unit;
      } catch (error) {
        throw translateDuplicate(error, "This unit code already exists in the semester.");
      }
    },
  };
}
