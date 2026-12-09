# Onus AI — Phase 1: Repository Audit and Backend Plan

Status: **for review**. No production code was changed in this phase.

> Backend language decision (added after review): the backend uses **JavaScript ES Modules only**,
> with `.js` files, `"type": "module"` and JSDoc. No TypeScript, no `tsconfig`, no build step.
> The backend folder is `backend/`.

Date: 2026-12-09. Branch: `freebuff/9b2caa9deec6812b5727bb3b`.

> Data-layer revision: the master prompt now requires `mysql2/promise` with hand-written SQL
> migrations and forbids Prisma. Where this audit proposes Prisma, the implementation uses a
> MySQL pool, repositories and numbered SQL migrations. See [`database.md`](./database.md).

---

## 1. What this phase covers

The master prompt asks for a repository audit before any backend code:

- inspect the existing project and its architecture;
- identify every mock capability and the real endpoint it needs;
- identify current authentication and role handling;
- propose a backend architecture and an implementation plan;
- identify conflicts with the existing frontend.

This document answers those five points and lists the decisions needed before Phase 2 starts.

---

## 2. Current repository facts (measured)

| Item | Finding |
| --- | --- |
| App type | TanStack Start (React 19) single-page app with SSR, built by Vite 8 |
| Language | TypeScript 5.8, `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` |
| Styling | Tailwind CSS 4 plus a large hand-written `src/styles.css` design system |
| Data layer | TanStack Query 5 |
| Routes | 22 route files in `src/routes` (`__root`, app routes, library routes, public pages) |
| Frontend API surface | **108 methods** in `src/services/api.ts`, **20 methods** in `src/services/library-api.ts` |
| DTOs | `src/types/api.ts` (platform), `src/types/library.ts` (Academic Library) |
| Mock modules | `src/mocks/legalData.ts`, `corpus.ts`, `studyData.ts`, `lecturerData.ts`, `libraryApi.ts`, `libraryData.ts`, `audit.ts`, `store.ts` |
| Mock persistence | `localStorage` with the `onus.` prefix only; no server state |
| Tests | 4 Vitest + Testing Library files in `src/test` (jsdom). No API or database tests |
| Server code | None. `src/server.ts` is only an SSR error wrapper. No Express, no database, no file storage |
| Build output | Nitro build with Cloudflare as the default target (Lovable hosting) |
| Local Node | v24.22.1 in the VM (Render should use Node 22 LTS) |
| Repo ownership | Connected to Lovable. `AGENTS.md` forbids rewriting published history and forbids hand edits to `supabase/migrations/` or `drizzle/` |
| Secrets present | None. No `DATABASE_URL`, no R2 keys, no mail keys |

There is **no backend of any kind today**. Every screen works from browser memory.

---

## 3. Frontend architecture and request flow

```
Route (src/routes/*.tsx)
  └── component (src/components/**)
        └── TanStack Query hook
              └── src/services/api.ts  or  src/services/library-api.ts
                    ├── USE_MOCK_* = true  →  src/mocks/**  (localStorage)
                    └── USE_MOCK_* = false →  fetch(VITE_API_BASE_URL + path, credentials: "include")
```

Key details that the backend must respect:

1. **`request<T>()` expects the bare DTO in the body.** It reads the error message from `payload.message`. Any new envelope must be unwrapped in the adapter, not by editing 100 call sites.
2. **Cookies are already assumed.** Both adapters send `credentials: "include"` and set only `Content-Type: application/json`. Cookie sessions need no frontend change for JSON calls.
3. **One global switch.** `VITE_USE_MOCK_API !== "false"` controls both `src/services/api.ts` and `library-api.ts`. There is no per-module switch, so a partial cutover needs one.
4. **The library adapter adds artificial delay** (150–350 ms) and the mock upload simulates progress. Real upload progress must come from `XMLHttpRequest`/`fetch` streaming.
5. **`routeTree.gen.ts` is generated** by the TanStack plugin. The backend work must not touch it.

---

## 4. Mock capability inventory and backend target

| Module | Frontend service methods | Today | Real backend target |
| --- | --- | --- | --- |
| Auth | `me`, `register`, `login`, `demoLogin`, `switchDemoRole`, `logout`, `forgotPassword` | In-memory accounts, demo profiles in `localStorage`, no sessions | Sessions table + Argon2id + cookies + email verification + reset + TOTP for admins |
| Profile | `updateProfile` | `localStorage` profile | `users`, `user_profiles` |
| Units / syllabus | `getUnits` | Static corpus | `academic_units`, `syllabus_topics` (read-only for students) |
| Tutor chats | `getChats`, `getChat`, `deleteChat`, `askTutor`, `flagAnswer` | Generated answers from a small corpus | `chats`, `chat_messages`, `answer_flags`; AI provider stays behind an abstraction (Phase 6) |
| Briefs / citations | `getBriefs`, `getBrief`, `getCitationGraph`, `markBriefStudied`, `endorseBrief` | Static corpus | `briefs`, `citation_edges`, `brief_endorsements` |
| Saved library | `getSavedLibrary`, `toggleBookmark`, `toggleOfflineSource`, `addNote`, `deleteNote` | `localStorage` | `bookmarks`, `notes`, `offline_packs` |
| Practice | `getQuiz`, `submitQuiz`, `getPastPapers`, `reviewIrac` | Seeded questions, deterministic marking | `quiz_questions`, `quiz_attempts`, `past_papers`, `irac_reviews` |
| Revision | `getFlashcards`, `rateFlashcard`, `createFlashcard`, `getProgress` | Seeded cards with SRS dates | `flashcards`, `flashcard_reviews` |
| Study groups | `getGroups`, `createGroup`, `joinGroup`, messages, notes, decks, moots | `localStorage` | `study_groups`, `group_members`, `group_messages`, `group_cards`, `group_moots` |
| Moot court | `getMootProblems`, `getMootSessions`, `startMoot`, `submitMootRound`, `deleteMootSession` | Seeded problems + template rounds | `moot_problems`, `moot_sessions`, `moot_rounds` |
| Lecturer portal | 30 methods: classes, students, assignments, exams, marking, insights, brief reviews, materials, announcements, settings | `localStorage` | Lecturer tables, all scoped to the lecturer's own classes |
| Billing | `initiateStk`, `getStkStatus` | Simulated STK push, no money moves | `payments`, `transactions`; provider adapter, verified callbacks only |
| Admin | documents, flags, eval, users, usage, institutions, audit, sync log | `localStorage` | Admin tables + audit log |
| Data rights | `exportStudyData`, `deleteAccount` | Local export/clear | Export and deletion requests, audit trail |
| **Academic Library** | 20 methods (see below) | Seeded metadata + `localStorage`; one sample PDF | Library schema + R2 + streaming download |

### Academic Library today

- Seeded academic structure: 2 programmes (LLB, KSL), sample years, semesters and units. Some units reuse existing corpus ids (contract, constitutional, torts, criminal, civil-litigation) and are marked `sample` in the UI.
- 18 seeded material records. Only `public/library/sample-unit-notes.pdf` (1,380 bytes) is a real file. Other records show "Preview is not available".
- `localStorage` keys: `library.materials`, `library.saved`, `library.premium`.
- Access checks run **in the browser**: `requireUser`, `requireAdmin`, `isAdmin`. Students cannot see drafts only because the mock filters them.
- Premium is a demo switch (`setDemoPremiumUnlocked`). No entitlement record, no payment, no expiry.
- No institution level in the hierarchy. `AcademicProgramme` has no institution field.
- No pagination, no server search, no version history, no archived state, no access history.

These gaps map directly to the Phase 4 work.

---

## 5. Authentication and roles today

- `AuthProvider` calls `api.me` once and keeps the profile in Query cache.
- `AuthGate` renders the login screen when the profile is null. This is a UI gate only.
- `requireUser`, `requireStaff`, `requireAdmin` throw in the browser. They are **not** access control.
- Demo logins create fixed profiles (`demo-student`, `demo-lecturer`, `demo-admin`).
- Signup stores the password in a module array in plain text (never persisted, but still client-side).
- Roles: `student`, `lecturer`, `admin`.
- There is **no** MFA, session revocation, email verification, password reset token, or account status check in the frontend.

Implication: the backend must be the only source of truth for identity and permissions. The frontend gate stays as a convenience.

---

## 6. Conflicts and risks found

| ID | Conflict | Impact | Proposed handling |
| --- | --- | --- | --- |
| C1 | Repo is Lovable-managed and builds the frontend from the root | Adding Express deps to the root `package.json`/`tsconfig` can break the Lovable build | Put the backend in `backend/` with its **own** `package.json` and `vitest.config.js`, written in JavaScript. Root `tsconfig` includes only `src`, so nothing changes. No edits to `routeTree.gen.ts` or `drizzle/` |
| C2 | Cookie auth across sites (Render API vs Lovable or preview app) | Third-party cookies are blocked in Safari and Firefox; `SameSite=None` alone will not fix it | Recommend same-site custom domains (`app.` + `api.`). In dev, use a Vite proxy so the browser sees one origin. Explicitly documented; needs the user's domain decision |
| C3 | `request<T>()` expects a bare DTO; the spec asks for a consistent envelope and pagination | Changing every call site is risky | Backend returns `{ data, meta? }`. Add a 6-line unwrap in both adapters that also accepts bare bodies. Library list endpoints then get real pagination |
| C4 | Frontend has only `draft | published`; the spec adds `unpublished` and `archived` | Type mismatch | Additive union in `src/types/library.ts`; UI keeps working because filters treat unknown states as not published |
| C5 | Spec requires mandatory TOTP MFA for admins; no MFA screen exists | Admin login cannot complete | Add a second login step plus enrollment/recovery-code screens in Phase 3, behind the existing auth form |
| C6 | Admin Library UI trusts `includeDrafts` from the client | A student could ask for drafts | Backend ignores role-changing query flags; drafts are returned only to an authorised admin session |
| C7 | Root Vitest includes `src/**` only | Backend tests would not run | Separate `backend/vitest.config.js`; `npm test` at root stays unchanged |
| C8 | Library has no institution level; admin `Institution` DTO is a billing record | Two meanings of "institution" | One `institutions` table with optional billing fields. Library gets `institutionId` on programmes (additive, nullable in DTO) |
| C9 | Upload path is metadata-only; no bytes, no storage key | Phase 4 must stream multipart, not JSON | New `POST /api/admin/library/materials` as `multipart/form-data`, while JSON metadata creation stays possible for tests |
| C10 | Spec asks for malware scanning on Render | A full ClamAV daemon is not practical on a small Render instance | Pluggable scanner: `clamav` TCP if `CLAMAV_HOST` is set, otherwise a production upload is **rejected** (fail closed). Development uses structural PDF checks. Needs the user's choice |
| C11 | Email verification/reset needs a mail provider | No provider account exists | Provider interface with a console transport in development; real provider keys added later. No fake "email sent" success in production |
| C12 | Demo data must keep working while modules cut over | One global mock flag cannot switch one module | Add `VITE_LIBRARY_API_MODE=live` (per module) so the Library can go live while the rest stays mock |
| C13 | Simulated M-Pesa calls exist in the UI | Frontend could imply a payment succeeded | Keep the demo path labelled. Backend will not mark an entitlement paid without a verified provider callback |
| C14 | PDF size limit is 20 MB in the browser only | Memory and abuse risk on the server | Backend limit configurable (`MAX_PDF_BYTES`), streamed to R2, enforced again after upload |
| C15 | `GET /api/me/export` and `DELETE /api/me` already exist in the frontend | Data-rights endpoints must exist before the switch | Implement in Phase 3/5 with a deletion-request flow, not a hard delete without retention review |

---

## 7. Proposed backend architecture

```
backend/
  package.json            # independent from the frontend build, "type": "module"
  vitest.config.js
  prisma/
    schema.prisma
    migrations/
    seed.js
  src/
    app.js                # express app factory (testable, no listen)
    server.js             # listen + graceful shutdown
    config/env.js         # zod-validated environment
    db/prisma.js
    middleware/           # auth, roles, csrf, rate-limit, validate, errors, request-id, audit
    controllers/          # request and response mapping per module
    services/             # rules and transactions per module
    validators/           # zod schemas per module
    routes/               # express routers per module
    integrations/         # mail, storage (R2), scanner, AI, payments
    jobs/                 # scheduled cleanup and retention work
    utils/
  tests/
```

Rules:

- Routes do HTTP only. Controllers map request → service. Services hold rules and transactions. Prisma access stays in services or repositories.
- Every request body, query and param is parsed by Zod. Unknown fields are rejected.
- One error handler produces `{ message, code?, fields? }`; no stack traces outside development.
- `app.ts` builds the app without listening so Supertest can test it.

### Key dependencies (to pin in Phase 2)

`express`, `@prisma/client`, `prisma`, `zod`, `argon2`, `helmet`, `cookie-parser`, `csurf`-alternative (`csrf-csrf` or a small double-submit implementation), `express-rate-limit`, `rate-limit-redis` only if needed, `multer` (memory/disk with limits) or `busboy`, `@aws-sdk/client-s3` (R2 is S3-compatible), `pino`, `pino-http`, `nodemailer`, `otplib`, `qrcode`, `file-type` (signature sniffing), `vitest`, `supertest`.

I will verify each package is maintained and record exact versions in Phase 2.

### Session model

- Opaque session id (256-bit random), stored hashed in `sessions`.
- Cookie: `HttpOnly`, `Secure` in production, `SameSite=Lax` (same-site deployment) with `__Host-` prefix.
- Sliding expiry (idle 30 min for admins, 7 days for students) plus absolute expiry.
- Rotate the session id on login and on privilege change. Revoke all on password reset.
- CSRF: double-submit token for state-changing requests, `Origin` check, `SameSite` cookie.
- Login throttle per account and per IP; generic error messages; Argon2id parameters recorded with the hash.
- Admin TOTP: secret encrypted at rest, 10 single-use recovery codes hashed.

---

## 8. Database plan (Phase 2 target)

Core entities and relationships:

```
institutions 1─* programmes 1─* academic_years 1─* semesters 1─* units 1─* materials
users 1─* sessions
users 1─* saved_materials *─1 materials
users 1─* entitlements *─1 (plan | material | programme)
users 1─* payments 1─* transactions
materials 1─* material_versions 1─1 file_objects
materials 1─* material_access_events
users 1─* audit_logs
```

Library metadata on `materials`: title, description, institution/programme/year/semester/unit FKs, category enum, lecture date, status enum (`draft`, `published`, `unpublished`, `archived`), access enum (`free`, `premium`), current version FK, uploader FK, timestamps, download count, `deleted_at`.

`file_objects`: random storage key (opaque, not the filename), original filename, byte size, MIME, SHA-256, scan status (`pending`, `clean`, `infected`, `failed`), quarantine flag, created at. No file bytes in MySQL.

Indexes planned: `materials(status, unit_id, published_at)`, `materials(unit_id, category)`, full-text index on `title`/`description` (or a search table), `saved_materials(user_id, created_at)`, `audit_logs(actor_id, created_at)`, `sessions(user_id)`, `sessions(expires_at)`.

Hard constraints: unique `(programme_id, year_number)`, `(year_id, semester_number)`, `units(code, programme_id)`, `materials(current_version_id)` not null when published, `users.email` unique, one saved row per `(user_id, material_id)`, one active entitlement per `(user_id, scope)`.

Deletion: soft delete plus retention. A published material moves to `archived` first. File purges are a separate audited job.

The full ER diagram, with every column, is a Phase 2 deliverable (`docs/backend/erd.md`, Mermaid).

---

## 9. API surface plan

### Phase 2 (foundation)

`GET /healthz`, `GET /readyz`, `GET /api/version`. No auth.

### Phase 3 (auth and permissions)

```
POST   /api/auth/register
POST   /api/auth/login              → session cookie (+ MFA challenge for admins)
POST   /api/auth/mfa/verify
POST   /api/auth/logout
POST   /api/auth/refresh            (only if a refresh design is adopted; opaque session preferred)
GET    /api/auth/me
POST   /api/auth/forgot-password
POST   /api/auth/reset-password
POST   /api/auth/verify-email
POST   /api/auth/resend-verification
GET    /api/auth/csrf
POST   /api/auth/mfa/setup | /enable | /disable | /recovery-codes (admin)
PATCH  /api/me
GET    /api/me/export
DELETE /api/me                      (deletion request)
GET    /api/admin/users | PATCH /api/admin/users/:id
GET    /api/admin/audit
```

### Phase 4 (Academic Library)

Student:

```
GET  /api/library/programmes | /years | /semesters | /units
GET  /api/library/materials?q&programmeId&yearId&semesterId&unitId&category&access&page&pageSize&sort
GET  /api/library/materials/:id
GET  /api/library/materials/:id/preview     (short-lived signed URL or stream)
GET  /api/library/materials/:id/download    (authorised + audit + counter)
GET  /api/library/saved
PUT  /api/library/saved/:materialId
DELETE /api/library/saved/:materialId
GET  /api/library/entitlements
```

Admin:

```
GET    /api/admin/library/overview
GET    /api/admin/library/materials?status&page...
POST   /api/admin/library/materials         (multipart PDF)
PATCH  /api/admin/library/materials/:id
PUT    /api/admin/library/materials/:id/file
POST   /api/admin/library/materials/:id/publish | /unpublish | /archive
DELETE /api/admin/library/materials/:id
GET    /api/admin/library/uploads
GET    /api/admin/library/access-events
CRUD   /api/admin/institutions | /programmes | /years | /semesters | /units
```

Existing paths in `library-api.ts` already match most of these. The adapter needs changes only for upload (multipart), pagination and download.

### Phases 5–6

Remaining platform modules, in dependency order: academic read models → chats/tutor (with provider abstraction; deterministic engine until a model key exists) → revision/practice → groups/moot → lecturer → notifications/payments → analytics. AI features stay behind `providers/ai` and are labelled as demo until a real model is connected.

---

## 10. Security controls mapped to the spec

| Control | Where |
| --- | --- |
| Password hashing | Argon2id, `auth.service.ts`; rehash on login when parameters change |
| SQL injection | Prisma parameterised queries; no raw SQL except reviewed migrations |
| XSS | JSON API only; Helmet; no HTML from user input in emails |
| CSRF | Double-submit token + `Origin` check on unsafe methods |
| Access control | `requireAuth` / `requireRole` / `requireMaterialAccess` middleware + service re-check |
| IDOR | Authorization reads the resource, never trusts the id alone |
| Upload abuse | Extension + MIME + magic bytes + size limit + random key + private bucket + scan status |
| Download abuse | Every access authorised; signed URL TTL 60 s; range support; audit row |
| Brute force | Per-IP and per-account rate limits, exponential backoff, generic errors |
| Sessions | Opaque ids, hashed at rest, rotation, revocation list |
| Secrets | Env only; `.env.example` with placeholders; no secrets in git |
| Logging | Pino with request id; tokens, cookies and passwords redacted |
| Headers | Helmet, HSTS in production, strict CORS allowlist |
| Dependency checks | `npm audit` in Phase 7 with a recorded report |
| Backups | Railway MySQL automated backups + documented restore and test restore |

---

## 11. Phase plan and exit criteria

| Phase | Deliverable | Exit criteria |
| --- | --- | --- |
| 1 | This audit and plan | User approves the plan and the decisions in §12 |
| 2 | `backend/` foundation: Express + JavaScript + Prisma + config + errors + health + migrations | Server starts; health returns 200; migration applies to a real MySQL 8.4; `npm test` in `backend` passes; root build and tests unchanged |
| 3 | Auth, sessions, roles, CSRF, rate limits, audit, admin TOTP | Auth and permission tests pass, including the seven negative cases in the spec; admin MFA enrol/verify works |
| 4 | Academic Library end to end, including R2 upload and streaming | Upload/publish/download/save/premium tests pass; frontend Library works against the backend with mocks off for that module only |
| 5 | Core platform modules | Each module migrated with its tests; demo mode still available |
| 6 | Legal AI foundation | Ingestion, retrieval and provider interface tested without paid model calls |
| 7 | Security and integration pass | Full suite executed; findings fixed or documented |
| 8 | Deployment prep | Render/Railway/R2 runbooks, `.env.example`, no secrets committed; deploy only on approval |

No phase is skipped. Mock data is removed per module only after that module's real tests pass.

---

## 12. Decisions needed before Phase 2

1. **Database access.** No MySQL is available in this VM (no server, no Docker) and no credentials exist.
   - Option A (recommended): create a Railway MySQL 8.4 service and save its public TLS `DATABASE_URL` as a Freebuff project secret. Phase 2 then applies and tests real migrations.
   - Option B: build Phase 2 against a local MySQL that I install in the VM. Migrations are proven locally but not against Railway, and the server must be reinstalled after a checkpoint.
2. **Domains / cookies.** Cookie sessions need the app and API on the same site. Do you have a domain for `app.` and `api.`? Without one, production login from `lovable.app` will be blocked by browsers and we must document a temporary same-site proxy.
3. **Malware scanning.** Choose fail-closed structural validation + pluggable ClamAV, or a hosted scanning API (needs a key and sends files to a third party).
4. **Email provider** for verification and reset. Until one is chosen, development uses a console transport and production refuses to start without a provider.

---

## 13. Tests to run at each phase

Phase 1 changes documentation only, so there is nothing to execute. Baseline for later comparison:
`npm run build` (root) and `npm test` (root, 4 files) must stay green after every backend change, because the backend lives outside the frontend build.

Phase 2 adds: health tests, config validation tests, migration smoke test.
Phase 3 adds: the auth matrix (student, lecturer, admin, unauthenticated), MFA tests, CSRF tests, rate-limit tests.
Phase 4 adds: PDF validation, upload role checks, draft visibility, premium and revoked-entitlement access, signed-URL expiry, saved materials, download authorisation.

---

## 14. What is not in scope yet

- No AI model calls, no GPU, no embeddings service.
- No video, audio or transcription.
- No payment provider integration; entitlements are modelled so a provider can be added.
- No changes to the frontend in Phase 1.
