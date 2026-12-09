# Phase 2 — Backend foundation

Status: **complete**. JavaScript ES Modules only, `backend/` folder, Express 5, MySQL 8.4 through
`mysql2/promise`. No TypeScript and no ORM.

Date: 2026-12-09. Branch: `freebuff/9b2caa9deec6812b5727bb3b`.

> Revision note: the first cut of this phase used Prisma. The master prompt now forbids Prisma and
> requires `mysql2/promise` with hand-written SQL migrations, so the data layer was replaced.
> Nothing in the database was destructively changed: the new migrations use
> `CREATE TABLE IF NOT EXISTS` and are recorded in `schema_migrations`.

## 1. What is in place

- Express 5 app factory (`createApp`) that can be tested without listening.
- Zod-validated environment (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL`,
  `DB_SSL_VERIFY`, `DB_POOL_SIZE`, session settings, CORS, limits).
- One reusable MySQL pool (`src/config/database.js`) with TLS options, timeouts, keep-alive and a
  `checkDatabaseConnection` round trip.
- Health endpoints: `GET /healthz`, `GET /readyz` (3 s database timeout, no driver detail leaked),
  `GET /api/version`.
- Helmet, strict CORS allowlist, request ids, Pino logging with redaction, one error handler,
  graceful shutdown that closes the pool.
- SQL migration runner with a `schema_migrations` table, filename ordering, skip-if-applied,
  explicit failure reporting, and `npm run db:migrate` / `npm run db:status`.
- Repository layer over the pool using `execute()` and `?` placeholders only.
- Migration files `001`–`005` for institutions, users, sessions, auth tokens and audit logs.

## 2. Files

```
backend/package.json                 "type": "module", no TypeScript, no Prisma
backend/src/app.js                   app factory
backend/src/server.js                pool, repositories, listen, shutdown
backend/src/config/env.js            Zod environment
backend/src/config/database.js       MySQL pool and health check
backend/src/db/mappers.js            snake_case rows → camelCase objects
backend/src/db/migrate.js            migration runner
backend/src/db/migrate-cli.js        db:migrate / db:status CLI
backend/src/lib/app-error.js         typed safe errors
backend/src/lib/logger.js            Pino with redaction
backend/src/middleware/error-handler.js
backend/src/middleware/not-found.js
backend/src/middleware/request-id.js
backend/src/routes/health.js
backend/src/repositories/*.js
backend/database/migrations/001..005
backend/tests/*.test.js
backend/.env.example
```

## 3. Database

Migration files, applied in order:

| File | Tables |
| --- | --- |
| `001_create_institutions.sql` | `institutions` |
| `002_create_users.sql` | `users` |
| `003_create_sessions.sql` | `sessions` |
| `004_create_auth_tokens.sql` | `password_reset_tokens`, `email_verification_tokens`, `mfa_recovery_codes` |
| `005_create_audit_logs.sql` | `audit_logs` |

Foreign keys, unique keys and indexes are documented in
[`docs/backend/database.md`](./database.md), with the ER diagram and migration procedure.

## 4. Checks actually run

At the end of this phase: `cd backend && npm test` → **23 passed, 4 files**.

After the mySQL conversion and Phase 3, the same command reports **64 passed, 9 files** (see the
Phase 3 report). Server boot check in this workspace:

- `GET /healthz` → 200
- `GET /readyz` → 503 (no MySQL in this workspace; the check is real, not stubbed)
- `GET /api/auth/csrf` → 200
- `GET /api/admin/users` → 401
- graceful shutdown closes the pool.

On the developer machine, MySQL 8.4 runs locally on port 3307. The Prisma-made tables from the
earlier prototype are still present; the `IF NOT EXISTS` migrations are safe to run beside them.
For a clean schema, drop and recreate the development database once and run `npm run db:migrate`.

## 5. Outstanding

1. The SQL migrations have not been executed in this workspace (no MySQL server here).
2. Root frontend build/tests are untouched by this folder and were not re-run for this change.
3. `mysql2` pool sizing is untuned until there is real traffic.

## 6. Next phase

Phase 3 was delivered next: authentication, sessions, roles, CSRF, lockout, admin TOTP and audit
logging. See [`phase-3-auth.md`](./phase-3-auth.md).
