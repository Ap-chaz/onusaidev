import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.resolve(here, "../../database/migrations");
export const MIGRATIONS_TABLE = "schema_migrations";

/**
 * Applied migration ids. The table is created once and never reset by code.
 *
 * @param {import("mysql2/promise").Connection | import("mysql2/promise").Pool} connection
 */
export async function ensureMigrationsTable(connection) {
  await connection.query(
    `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
       id VARCHAR(191) NOT NULL,
       applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
       PRIMARY KEY (id)
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  );
}

/**
 * Migration files in the order they must run: plain filename sort.
 *
 * @param {string} [dir]
 * @returns {Promise<string[]>}
 */
export async function listMigrationFiles(dir = MIGRATIONS_DIR) {
  const entries = await readdir(dir);
  return entries.filter((name) => name.endsWith(".sql")).sort();
}

/**
 * @param {import("mysql2/promise").Connection | import("mysql2/promise").Pool} connection
 * @param {{ dir?: string, logger?: { info: Function, error: Function } }} [options]
 */
export async function getMigrationStatus(connection, options = {}) {
  await ensureMigrationsTable(connection);
  const [rows] = await connection.query(`SELECT id FROM ${MIGRATIONS_TABLE} ORDER BY id`);
  const applied = rows.map((row) => row.id);
  const files = await listMigrationFiles(options.dir ?? MIGRATIONS_DIR);
  return {
    applied,
    pending: files.filter((file) => !applied.includes(file)),
  };
}

/**
 * Apply every pending file once, in order. A file is recorded only after it succeeds.
 * MySQL DDL commits implicitly, so a failed file can leave partial changes: fix forward with a
 * new migration instead of editing one that was already applied.
 *
 * @param {import("mysql2/promise").Connection | import("mysql2/promise").Pool} connection
 * @param {{ dir?: string, logger?: { info: Function, error: Function } }} [options]
 */
export async function runMigrations(connection, options = {}) {
  const dir = options.dir ?? MIGRATIONS_DIR;
  const logger = options.logger ?? console;

  const { pending } = await getMigrationStatus(connection, { dir });

  for (const file of pending) {
    const sql = await readFile(path.join(dir, file), "utf8");
    try {
      await connection.query(sql);
      await connection.query(`INSERT INTO ${MIGRATIONS_TABLE} (id) VALUES (?)`, [file]);
      logger.info(`Applied ${file}`);
    } catch (error) {
      logger.error(`Migration ${file} failed: ${error.message}`);
      throw new Error(`Migration ${file} failed. The database was not advanced for this file.`, {
        cause: error,
      });
    }
  }

  return { applied: pending };
}
