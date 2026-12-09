import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getMigrationStatus, runMigrations } from "../src/db/migrate.js";

/** @param {string[]} applied */
function stubConnection(applied) {
  const statements = [];
  return {
    applied,
    statements,
    async query(sql, params = []) {
      statements.push({ sql: sql.trim().slice(0, 40), params });
      if (sql.includes("CREATE TABLE IF NOT EXISTS schema_migrations")) return [{}];
      if (sql.includes("SELECT id FROM schema_migrations")) {
        return [applied.map((id) => ({ id }))];
      }
      if (sql.includes("INSERT INTO schema_migrations")) {
        applied.push(params[0]);
        return [{}];
      }
      if (sql.includes("BOOM")) throw new Error("syntax error near BOOM");
      return [{}];
    },
  };
}

describe("migration runner", () => {
  /** @type {string} */
  let dir;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "onus-migrations-"));
    await writeFile(path.join(dir, "002_second.sql"), "CREATE TABLE second (id INT);");
    await writeFile(path.join(dir, "001_first.sql"), "CREATE TABLE first (id INT);");
    await writeFile(path.join(dir, "notes.txt"), "ignored");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("applies pending files in filename order and records each one", async () => {
    const connection = stubConnection([]);
    const logger = { info() {}, error() {} };

    const result = await runMigrations(connection, { dir, logger });

    expect(result.applied).toEqual(["001_first.sql", "002_second.sql"]);
    expect(connection.applied).toEqual(["001_first.sql", "002_second.sql"]);
  });

  it("skips migrations that already ran", async () => {
    const connection = stubConnection(["001_first.sql"]);
    const logger = { info() {}, error() {} };

    const result = await runMigrations(connection, { dir, logger });

    expect(result.applied).toEqual(["002_second.sql"]);
    expect(connection.applied).toEqual(["001_first.sql", "002_second.sql"]);
  });

  it("reports status without applying anything", async () => {
    const connection = stubConnection(["001_first.sql"]);

    const status = await getMigrationStatus(connection, { dir });

    expect(status.applied).toEqual(["001_first.sql"]);
    expect(status.pending).toEqual(["002_second.sql"]);
  });

  it("stops and reports the failing file", async () => {
    await writeFile(path.join(dir, "003_broken.sql"), "BOOM;");
    const connection = stubConnection([]);
    const errors = [];

    await expect(
      runMigrations(connection, {
        dir,
        logger: { info() {}, error: (message) => errors.push(message) },
      }),
    ).rejects.toThrow(/003_broken\.sql failed/);

    expect(errors[0]).toMatch(/003_broken\.sql failed/);
    expect(connection.applied).toEqual(["001_first.sql", "002_second.sql"]);
  });
});
