# Onus AI — Phase 2: Backend Foundation

Status: **complete except the live migration**, which waits for `DATABASE_URL`.
Date: 2026-12-09.

---

## 1. What was implemented

- A separate backend package in `server/` with its own dependencies, TypeScript config and tests.
  The Lovable-managed frontend build at the repo root is unchanged.
- Express 5 app factory that builds the app without listening, so tests can call it directly.
- Strict environment validation at boot. A bad deploy fails with every problem listed.
- JSON and URL-encoded body parsing with a 256 kB limit.
- Security headers (Helmet), CORS with an explicit origin allowlist and credentials, and
  `X-Request-Id` propagation.
- Structured JSON logging with Pino. Request logs keep only id, method, URL and remote address.
  Cookies, authorization, CSRF tokens, passwords and connection strings are redacted.
- One error handler: Zod errors become `400 VALIDATION_ERROR` with field messages, `AppError`
  keeps its status, malformed JSON becomes `400 INVALID_JSON`, oversized bodies become
  `413 PAYLOAD_TOO_LARGE`, and unexpected errors become a generic 500 with no stack or detail.
- Health endpoints: `/healthz` (process), `/readyz` (`SELECT 1` with a 3 s timeout), `/api/version`.
- Prisma 6.19.3 client with the MySQL provider and the first migration for the identity foundation.
- Graceful shutdown on SIGTERM/SIGINT with a 10 s force-exit guard, plus rejection and exception logging.

## 2. Files created or modified

Created:

```
server/package.json
server/package-lock.json          (generated, commit it for reproducible Render builds)
server/tsconfig.json
server/tsconfig.build.json
server/vitest.config.ts
server/.env.example
server/README.md
server/prisma/schema.prisma
server/prisma/migrations/migration_lock.toml
server/prisma/migrations/20261209193000_init/migration.sql
server/src/app.ts
server/src/server.ts
server/src/config/env.ts
server/src/db/prisma.ts
server/src/lib/app-error.ts
server/src/lib/logger.ts
server/src/middleware/error-handler.ts
server/src/middleware/not-found.ts
server/src/middleware/request-id.ts
server/src/routes/health.ts
server/src/types/express.d.ts
server/tests/helpers/config.ts
server/tests/env.test.ts
server/tests/health.test.ts
server/tests/errors.test.ts
server/tests/security.test.ts
docs/backend/phase-2-foundation.md
```

Modified: `.gitignore` (ignore `.env` and `.env.*`, keep `.env.example`).

Not committed: `server/.env` (local placeholders, gitignored), `server/node_modules`, `server/dist`.

## 3. Database changes

Migration `20261209193000_init` creates:

| Table | Notes |
| --- | --- |
| `institutions` | Unique slug, country |
| `users` | Unique email, Argon2id hash column, role, status, email-verified time, institution FK, study level, language, low-data flag, subscription tier |
| `sessions` | Hashed token (unique `CHAR(64)`), expiry, revocation time, indexes on user and expiry |
| `password_reset_tokens` | Hashed token, expiry, single-use time |
| `email_verification_tokens` | Hashed token, expiry, single-use time |
| `audit_logs` | Actor FK, action, target, outcome, request id, IP, user agent, three indexes |

All tables use `utf8mb4`. Foreign keys: `users.institution_id` → `SET NULL`; token and session rows
cascade on user delete; `audit_logs.actor_id` → `SET NULL` so history survives account removal.

**Not yet applied to a database.** The SQL was generated from the schema with
`prisma migrate diff --from-empty` (no database needed) and the schema passes `prisma validate`.
Applying it needs the Railway MySQL URL.

## 4. API endpoints created

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/healthz` | Liveness. Always 200 when the process runs. |
| GET | `/readyz` | Readiness. 200 when MySQL answers, 503 otherwise. |
| GET | `/api/version` | Service name, version, commit, environment. |

No product endpoints yet. Auth endpoints arrive in Phase 3.

## 5. Security controls implemented

- Helmet headers, `x-powered-by` removed, HSTS enabled by Helmet.
- CORS: exact origin allowlist, credentials enabled, preflight cached for 10 minutes. A foreign
  origin receives no `Access-Control-Allow-Origin`.
- Request id accepted only when it matches `[A-Za-z0-9._:-]{8,64}`; otherwise replaced.
- Log redaction and minimal request serialisation. Health probes excluded from logs.
- Fail-fast config: `DATABASE_URL` and a 32+ character `SESSION_SECRET` are mandatory outside tests.
- No stack traces or driver messages in responses. `/readyz` never returns the database error.
- Body size limits, JSON type enforcement, consistent 404.
- Secrets: `.env` ignored; `.env.example` contains placeholders only.

## 6. Tests executed and actual results

| Command | Result |
| --- | --- |
| `cd server && npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd server && npm test` | **23 passed, 4 files**, exit 0 |
| `cd server && npm run build` (prisma generate + tsc) | exit 0, `dist/` produced |
| `node dist/server.js` then `curl /healthz` | **200** `{"status":"ok",...}` |
| `curl /readyz` (no reachable database) | **503** `{"status":"not_ready","checks":{"database":"down"}}`, no error detail leaked |
| Root `bun run build` | exit 0 |
| Root `bun run test` | **35 passed, 4 files**, exit 0 |

Test coverage in this phase: 8 environment tests, 4 health tests, 4 error-handler tests
(AppError, 403, Zod fields, hidden 500), 7 middleware tests (Helmet, CORS allow/deny, preflight,
request id, malformed JSON, 404).

Not executed: any database query or migration against a live MySQL. No database was available.

## 7. Outstanding issues

1. **`DATABASE_URL` is missing.** Create the Railway MySQL 8.4 service, copy the public connection
   URL, and save it in Settings → Project settings → Secrets. Then:
   `cd server && npm run prisma:migrate:deploy && npm test`.
2. **Prisma version.** `prisma@latest` currently resolves to `8.0.0-rc` (a release candidate), and
   Prisma 7 needs a different generator and driver adapters. I pinned the stable `6.19.3` line.
3. **Node version.** The VM has Node 24; Render should use Node 22 LTS, which the package `engines`
   field allows.
4. **TLS to Railway.** The URL must include the provider's TLS parameters. This will be checked when
   the URL is added.
5. **Email provider and malware scanner** are still undecided. They do not block Phase 3, which can
   use a console mail transport in development and refuse to send in production.

## 8. What remains for the next phase

Phase 3: authentication and permissions.

- Registration, login, logout, email verification, password reset, session rotation and revocation.
- Argon2id hashing, login throttling, generic credential errors, CSRF double-submit token.
- `requireAuth`, `requireRole`, `requireAdmin` middleware, and ownership checks in services.
- Mandatory TOTP MFA with recovery codes for administrators, plus the matching frontend login step.
- Audit records for login, failed login, role change and suspension.
- Tests for the permission matrix: student, lecturer, admin, anonymous; seven negative cases from
  the specification.
