import { randomUUID } from "node:crypto";

/** @param {any} row */
const institutionDto = (row) =>
  row && {
    id: row.id,
    name: row.name,
    slug: row.slug,
    country: row.country,
    createdAt: row.created_at,
  };

/** @param {any} row */
const programmeDto = (row) =>
  row && {
    id: row.id,
    institutionId: row.institution_id,
    name: row.name,
    slug: row.slug,
    awardLevel: row.award_level ?? null,
    createdAt: row.created_at,
  };

/** @param {any} row */
const yearDto = (row) =>
  row && {
    id: row.id,
    programmeId: row.programme_id,
    yearNumber: Number(row.year_number),
    createdAt: row.created_at,
  };

/** @param {any} row */
const semesterDto = (row) =>
  row && {
    id: row.id,
    yearId: row.year_id,
    semesterNumber: Number(row.semester_number),
    createdAt: row.created_at,
  };

/** @param {any} row */
export const unitDto = (row) =>
  row && {
    id: row.id,
    semesterId: row.semester_id,
    code: row.code,
    title: row.title,
    description: row.description ?? null,
    createdAt: row.created_at,
  };

/**
 * @param {import("mysql2/promise").Pool} pool
 */
export function createAcademicRepository(pool) {
  return {
    // ---- institutions --------------------------------------------------------------------
    async listInstitutions() {
      const [rows] = await pool.execute("SELECT * FROM institutions ORDER BY name ASC");
      return rows.map(institutionDto);
    },
    /** @param {string} id */
    async findInstitution(id) {
      const [rows] = await pool.execute("SELECT * FROM institutions WHERE id = ? LIMIT 1", [id]);
      return institutionDto(rows[0]);
    },
    /** @param {{ name: string, slug: string, country: string }} data */
    async createInstitution(data) {
      const id = randomUUID();
      await pool.execute(
        "INSERT INTO institutions (id, name, slug, country) VALUES (?, ?, ?, ?)",
        [id, data.name, data.slug, data.country],
      );
      const [rows] = await pool.execute("SELECT * FROM institutions WHERE id = ?", [id]);
      return institutionDto(rows[0]);
    },

    // ---- programmes -----------------------------------------------------------------------
    /** @param {string} institutionId */
    async listProgrammes(institutionId) {
      const [rows] = await pool.execute(
        "SELECT * FROM academic_programmes WHERE institution_id = ? ORDER BY name ASC",
        [institutionId],
      );
      return rows.map(programmeDto);
    },
    /** @param {string} id */
    async findProgramme(id) {
      const [rows] = await pool.execute(
        "SELECT * FROM academic_programmes WHERE id = ? LIMIT 1",
        [id],
      );
      return programmeDto(rows[0]);
    },
    /** @param {{ institutionId: string, name: string, slug: string, awardLevel: string | null }} data */
    async createProgramme(data) {
      const id = randomUUID();
      await pool.execute(
        "INSERT INTO academic_programmes (id, institution_id, name, slug, award_level) VALUES (?, ?, ?, ?, ?)",
        [id, data.institutionId, data.name, data.slug, data.awardLevel],
      );
      const [rows] = await pool.execute("SELECT * FROM academic_programmes WHERE id = ?", [id]);
      return programmeDto(rows[0]);
    },

    // ---- years ----------------------------------------------------------------------------
    /** @param {string} programmeId */
    async listYears(programmeId) {
      const [rows] = await pool.execute(
        "SELECT * FROM academic_years WHERE programme_id = ? ORDER BY year_number ASC",
        [programmeId],
      );
      return rows.map(yearDto);
    },
    /** @param {string} id */
    async findYear(id) {
      const [rows] = await pool.execute("SELECT * FROM academic_years WHERE id = ? LIMIT 1", [id]);
      return yearDto(rows[0]);
    },
    /** @param {{ programmeId: string, yearNumber: number }} data */
    async createYear(data) {
      const id = randomUUID();
      await pool.execute(
        "INSERT INTO academic_years (id, programme_id, year_number) VALUES (?, ?, ?)",
        [id, data.programmeId, data.yearNumber],
      );
      const [rows] = await pool.execute("SELECT * FROM academic_years WHERE id = ?", [id]);
      return yearDto(rows[0]);
    },

    // ---- semesters ------------------------------------------------------------------------
    /** @param {string} yearId */
    async listSemesters(yearId) {
      const [rows] = await pool.execute(
        "SELECT * FROM semesters WHERE year_id = ? ORDER BY semester_number ASC",
        [yearId],
      );
      return rows.map(semesterDto);
    },
    /** @param {string} id */
    async findSemester(id) {
      const [rows] = await pool.execute("SELECT * FROM semesters WHERE id = ? LIMIT 1", [id]);
      return semesterDto(rows[0]);
    },
    /** @param {{ yearId: string, semesterNumber: number }} data */
    async createSemester(data) {
      const id = randomUUID();
      await pool.execute(
        "INSERT INTO semesters (id, year_id, semester_number) VALUES (?, ?, ?)",
        [id, data.yearId, data.semesterNumber],
      );
      const [rows] = await pool.execute("SELECT * FROM semesters WHERE id = ?", [id]);
      return semesterDto(rows[0]);
    },

    // ---- units ----------------------------------------------------------------------------
    /** @param {string} semesterId */
    async listUnits(semesterId) {
      const [rows] = await pool.execute(
        "SELECT * FROM units WHERE semester_id = ? ORDER BY code ASC",
        [semesterId],
      );
      return rows.map(unitDto);
    },
    /** @param {string} id */
    async findUnit(id) {
      const [rows] = await pool.execute("SELECT * FROM units WHERE id = ? LIMIT 1", [id]);
      return unitDto(rows[0]);
    },
    /** @param {{ semesterId: string, code: string, title: string, description: string | null }} data */
    async createUnit(data) {
      const id = randomUUID();
      await pool.execute(
        "INSERT INTO units (id, semester_id, code, title, description) VALUES (?, ?, ?, ?, ?)",
        [id, data.semesterId, data.code, data.title, data.description],
      );
      const [rows] = await pool.execute("SELECT * FROM units WHERE id = ?", [id]);
      return unitDto(rows[0]);
    },
  };
}
