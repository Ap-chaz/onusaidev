# Phase 3 — Authentication, sessions, roles, CSRF and admin MFA

Status: **for review**. JavaScript ES Modules only. Branch `freebuff/9b2caa9deec6812b5727bb3b`.

Date: 2026-12-09.

---

## 1. What was implemented

- **Argon2id passwords** (`argon2` 0.44, 19 MiB, t=2, p=1), with automatic rehash on login when the cost changes.
- **Opaque cookie sessions.** 256-bit random token, stored only as SHA-256. `HttpOnly`, `SameSite=Lax`, `Secure` and `__Host-` prefix in production. Sliding idle expiry (30 min admin, 7 days student) plus a 30-day absolute limit. Session rotated on login; revoked on logout, suspend and password reset.
- **CSRF.** Double-submit token (`onus.csrf`, readable) plus `X-CSRF-Token` on every unsafe method, and an `Origin` allowlist. Tokens come from `GET /api/auth/csrf`.
- **Login throttling and lockout.** Per address+email fixed window, plus account lock after 5 failed passwords for 15 minutes. Generic "Email or password is not correct." for unknown email and wrong password.
- **RBAC.** `requireAuth`, `requireRole`, `requireMfaVerified`. Admin routes need an admin session that passed the second factor. The server ignores any role claim from the client.
- **Admin TOTP MFA.** Setup returns a base32 seed and `otpauth://` URL. The seed is encrypted with AES-256-GCM using a key derived from `SESSION_SECRET`. Ten single-use recovery codes are stored as SHA-256 hashes and shown once. Disable requires the password. Pending admin sessions can only call `/me`, MFA verify/setup/enable, and logout.
- **Password reset and email verification.** One-hour reset tokens, 24-hour verification tokens, both hashed at rest. Development prints mail to the log (`integrations/mail.js`); production refuses to claim delivery without a provider.
- **Audit log.** Login success/failure, lockout, MFA events, registration, reset, verification, profile update, admin user changes and deletion requests. Failures to write the audit log are logged but never fail the request.
- **Data rights.** `GET /api/me/export` returns the identity records; `DELETE /api/me` suspends the account, revokes sessions and records a deletion request. Hard deletion waits for the retention rules in Phase 5.
- **Profile.** `GET/PATCH /api/me` with a strict allowlist (`fullName`, `language`, `lowDataMode`, `studyLevel`). Unknown fields are rejected.

Not implemented in this phase: real email provider, shared-store rate limiting, refresh tokens (opaque sessions only), and frontend screens.

---

## 2. Files

New:

```
src/lib/cookies.js        session and CSRF cookie helpers
src/lib/crypto.js         AES-256-GCM, SHA-256, timing-safe compare
src/lib/dto.js            user and audit DTOs
src/lib/password.js       Argon2id hash/verify/rehash
src/lib/tokens.js         opaque tokens, recovery codes
src/lib/totp.js           base32, RFC 4226/6238 TOTP, otpauth URL
src/integrations/mail.js  development console transport
src/middleware/auth.js    session load, requireAuth/requireRole/requireMfaVerified
src/middleware/csrf.js    double-submit + Origin check
src/middleware/rate-limit.js
src/middleware/validate.js
src/services/auth.service.js
src/services/user.service.js
src/routes/auth.js
src/routes/me.js
src/routes/admin.js
database/migrations/001..005 (SQL schema, mysql2)
tests/auth.test.js        registration, login, lockout, permission matrix, MFA
tests/csrf.test.js
tests/lib.test.js         crypto, TOTP, password, tokens
tests/helpers/fake-repos.js  in-memory repositories
docs/backend/phase-3-auth.md
```

Changed: `src/app.js` (cookie parser, CSRF, routers, repositories), `src/server.js` (MySQL pool, repositories, mailer), `src/config/env.js` (session and database settings), `src/middleware/auth.js`, `backend/.env.example`, `tests/helpers/config.js`, `package.json` (adds `argon2`, `cookie-parser`, `mysql2`; removes Prisma).

Data layer: `mysql2/promise` with a repository per table (`src/repositories/`), SQL migrations
and a runner. See [`database.md`](./database.md).

---

## 3. Database changes

Migration `20261209200000_auth_sessions_mfa`:

- `users`: `passwordChangedAt`, `failedLoginCount`, `lockedUntil`, `mfaEnabled`, `mfaSecret` (encrypted, `VARCHAR(255)`).
- `sessions`: `mfaVerifiedAt` (null while an admin session is pending).
- New table `mfa_recovery_codes` (`id`, `userId`, `codeHash` unique, `usedAt`, `createdAt`), cascade delete with the user.

Apply with `cd backend && npm run db:migrate`.

---

## 4. Endpoints

```
GET    /api/auth/csrf
POST   /api/auth/register
POST   /api/auth/login
POST   /api/auth/mfa/verify
GET    /api/auth/me
POST   /api/auth/logout
POST   /api/auth/forgot-password
POST   /api/auth/reset-password
POST   /api/auth/verify-email
POST   /api/auth/resend-verification
POST   /api/auth/mfa/setup
POST   /api/auth/mfa/enable
POST   /api/auth/mfa/disable
POST   /api/auth/mfa/recovery-codes

GET    /api/me
PATCH  /api/me
GET    /api/me/export
DELETE /api/me

GET    /api/admin/users
PATCH  /api/admin/users/:id
GET    /api/admin/audit
```

Errors keep the Phase 2 shape `{ message, code, fields? }` with codes such as `UNAUTHORIZED`, `FORBIDDEN`, `MFA_REQUIRED`, `CSRF_FAILED`, `ACCOUNT_LOCKED`, `RATE_LIMITED`, `VALIDATION_ERROR`.

---

## 5. Security notes

- Passwords never appear in responses or logs. Pino redacts `password`, `token`, `totp`, `recoveryCode`, `secret`, cookies and authorization headers.
- Session and reset/verification tokens are hashed at rest; a database read cannot be replayed.
- TOTP secrets are encrypted with a key derived from `SESSION_SECRET`. Rotating that secret invalidates existing MFA seeds; document this before production.
- Login timing is equalised for unknown emails with a dummy Argon2 verification.
- Password policy is 12–128 characters. No composition rules (length beats symbols).
- Admin self-demotion and self-suspension are rejected to avoid locking out the last admin through the API. This is a guard, not a full "last admin" rule.
- Rate limiting is in memory: correct for one process, not for multiple Render instances. Phase 7 must move it to a shared store.
- Sessions and lockouts rely on the database defaults and indexes from Phase 2 plus the new columns.

---

## 6. Tests actually run

`cd backend && npm test` — **52 passed, 7 files**:

| File | Tests | Covers |
| --- | --- | --- |
| `auth.test.js` | 15 | register, duplicate email, login, generic failure, lockout, suspended account, permission matrix (anonymous/student/lecturer/admin/pending MFA), profile update, admin user update, MFA enrol and verify, recovery code, audit rows |
| `csrf.test.js` | 4 | token issue, missing token, mismatched token, foreign Origin |
| `lib.test.js` | 10 | Argon2id round trip, tamper detection, TOTP RFC vector and drift, base32, tokens |
| existing | 23 | health, errors, env, baseline security |

Also run: `npm run db:status` against a stub connection in tests, and `node src/server.js` with placeholder database settings → `/healthz` 200, `/readyz` 503 (no MySQL in this workspace), `GET /api/auth/csrf` 200, `GET /api/admin/users` 401 without a session. Shutdown closed the pool cleanly.

**Limit:** the auth tests use in-memory repositories. No MySQL was available in this workspace, so the migrations have **not** been applied here, and the flows have not been run against MySQL yet. Apply them on your machine with `npm run db:migrate`, then test the real login flow with curl.

---

## 7. Outstanding issues

1. `npm run db:migrate` must run on your local MySQL 8.4 (port 3307) to create the tables. The SQL files use `IF NOT EXISTS`, so they can also sit beside the earlier prototype tables.
2. The real flows (register → verify → login → admin MFA) still need a manual run against MySQL.
3. No email provider: reset and verification links print to the backend log in development and return 503 in production.
4. Rate limiting and lockout are per process.
5. No frontend changes yet: the Library and auth screens still use mocks until the adapter switch in Phase 4.
6. TOTP secret rotation (changing `SESSION_SECRET`) needs a re-enrol path for admins; plan it before production.

---

## 8. Next phase

Phase 4 — Academic Library backend: institutions → programmes → years → semesters → units → materials, admin-only upload/publish/unpublish/archive, PDF validation, private R2 storage, malware-scan hook, short-lived signed URLs, entitlements, saved materials, and role tests for every library route.
