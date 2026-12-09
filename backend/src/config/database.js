import mysql from "mysql2/promise";

/**
 * Build the single reusable MySQL pool for the process.
 *
 * `multipleStatements` stays off for the application. Only the migration runner turns it on,
 * because migration files contain several statements.
 *
 * @param {import("./env.js").AppConfig} config
 * @param {{ multipleStatements?: boolean, connectionLimit?: number }} [options]
 * @returns {import("mysql2/promise").Pool}
 */
export function createPool(config, options = {}) {
  return mysql.createPool({
    host: config.dbHost,
    port: config.dbPort,
    user: config.dbUser,
    password: config.dbPassword,
    database: config.dbName,
    charset: "utf8mb4",
    timezone: "Z",
    waitForConnections: true,
    connectionLimit: options.connectionLimit ?? config.dbPoolSize,
    queueLimit: 0,
    connectTimeout: 10_000,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
    multipleStatements: options.multipleStatements ?? false,
    ssl: config.dbSsl ? { rejectUnauthorized: config.dbSslVerify } : undefined,
  });
}

/**
 * Round trip used by `/readyz`. The caller decides how a failure is reported.
 *
 * @param {import("mysql2/promise").Pool} pool
 * @returns {Promise<void>}
 */
export async function checkDatabaseConnection(pool) {
  const connection = await pool.getConnection();
  try {
    await connection.query("SELECT 1");
  } finally {
    connection.release();
  }
}
