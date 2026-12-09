import "dotenv/config";

import { createPool } from "../config/database.js";
import { loadEnv } from "../config/env.js";
import { getMigrationStatus, runMigrations } from "./migrate.js";

/**
 * `npm run db:migrate` applies pending SQL files.
 * `npm run db:status` only reports.
 * The pool uses multipleStatements because one migration file holds several statements.
 */
async function main() {
  const config = loadEnv();
  const pool = createPool(config, { multipleStatements: true, connectionLimit: 1 });
  const command = process.argv[2] ?? "up";

  try {
    if (command === "status") {
      const { applied, pending } = await getMigrationStatus(pool);
      console.log(`Applied: ${applied.length}`);
      for (const id of applied) console.log(`  ✓ ${id}`);
      console.log(`Pending: ${pending.length}`);
      for (const id of pending) console.log(`  · ${id}`);
      return;
    }

    const { applied } = await runMigrations(pool);
    if (applied.length === 0) {
      console.log("Database is up to date. No migrations to apply.");
    } else {
      console.log(`Applied ${applied.length} migration(s).`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  if (error.cause) console.error(error.cause.message);
  process.exit(1);
});
