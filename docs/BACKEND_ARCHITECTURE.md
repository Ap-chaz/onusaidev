# Onus AI — Backend Architecture, ER Diagram & Final Verification Report

## 1. Architecture Summary

- **Runtime & Language:** Node.js LTS (`>=22 <25`), Express 5, **pure JavaScript ES Modules** (`.js`, `"type": "module"`, JSDoc types — zero TypeScript in `backend/`).
- **Database & Validation:** MySQL 8.4 via `mysql2/promise` parameterized prepared queries (`?` placeholders and allowlisted `UPDATE` columns), versioned SQL migrations (`001`–`011`), and runtime request validation via **Zod**.
- **Layering:**
  - `src/routes/` — Express routers + RBAC/MFA/validation middleware
  - `src/validators/` — strict Zod request/query/param schemas
  - `src/controllers/` — thin HTTP request/response handlers
  - `src/services/` — domain rules, transactions, privacy redaction, audit logging
  - `src/repositories/` — parameterized MySQL 8.4 queries & DTO mapping
  - `src/integrations/` — Cloudflare R2/local private storage, ClamAV/magic-byte scanner, `ai-provider.js` abstraction

---

## 2. Entity Relationship Diagram

```mermaid
erDiagram
  institutions ||--o{ users : "belongs to"
  institutions ||--|| institution_accounts : "billing & seats"
  institutions ||--o{ academic_programmes : "offers"
  academic_programmes ||--o{ academic_years : "has"
  academic_years ||--o{ semesters : "contains"
  semesters ||--o{ units : "contains"
  units ||--o{ materials : "organizes"
  materials ||--o{ material_versions : "versions"
  file_objects ||--o{ material_versions : "stored object"
  users ||--o{ sessions : "authenticates"
  users ||--o{ mfa_recovery_codes : "MFA recovery"
  users ||--o{ audit_logs : "audited actor"
  users ||--o{ saved_materials : "saves"
  materials ||--o{ saved_materials : "saved by"
  users ||--o{ entitlements : "premium access"
  users ||--o{ study_notes : "owns"
  users ||--o{ flashcards : "schedules"
  users ||--o{ quiz_attempts : "attempts"
  users ||--o{ study_group_members : "joins"
  study_groups ||--o{ study_group_members : "members"
  study_groups ||--o{ study_group_readings : "readings"
  study_groups ||--o{ study_group_notes : "notes"
  study_groups ||--o{ study_group_messages : "messages"
  study_groups ||--o{ study_group_cards : "shared deck"
  study_groups ||--o{ study_group_moots : "group moots"
  case_briefs ||--o| brief_endorsements : "endorsed"
  case_briefs ||--o| lecturer_brief_reviews : "reviewed"
  lecturer_classes ||--o{ lecturer_class_students : "roster"
  lecturer_classes ||--o{ lecturer_assignments : "tasks"
  lecturer_classes ||--o{ lecturer_exams : "exams"
  lecturer_classes ||--o{ lecturer_submissions : "marking queue"
  users ||--o{ ai_chat_sessions : "tutor chats"
  ai_chat_sessions ||--o{ ai_chat_messages : "messages"
  users ||--o{ moot_sessions : "solo moots"
  moot_sessions ||--o{ moot_rounds : "rounds"
  users ||--o{ flagged_answers : "triage"
  users ||--o| connect_profiles : "Connect profile"
  institutions ||--o{ institution_domains : "campus domains"
  connect_rooms ||--o{ connect_posts : "discussions"
  users ||--o{ connect_posts : "authors"
  connect_challenges ||--o{ connect_challenge_entries : "Case of the Week"
  users ||--o{ connect_peer_reviews : "peer IRAC swap"
  users ||--o{ connect_reputation_events : "unit reputation"
  study_group_moots ||--o| connect_moot_matches : "cross-campus moot"
```

---

## 3. REST API Modules

- **Health:** `GET /healthz`, `GET /readyz`, `GET /version`
- **Auth (`/api/auth`):** `GET /csrf`, `POST /register`, `POST /login`, `POST /logout`, `POST /verify-email`, `POST /resend-verification`, `POST /forgot-password`, `POST /reset-password`, `POST /mfa/setup`, `POST /mfa/enable`, `POST /mfa/verify`
- **Account & DPA 2019 (`/api/me`):** `GET /`, `PATCH /`, `GET /export`, `DELETE /`
- **Academic Library (`/api/library` & `/api/admin/library`):**
  - Hierarchy browsing, published material search/filter, signed short-lived preview/download, saved materials, premium entitlements
  - Admin-only PDF upload (extension + MIME + `%PDF-` signature + malware scan/quarantine), metadata edit, file replacement, publish/unpublish/archive/delete
- **Admin Console (`/api/admin`):**
  - Staff flags (`/flags`, `/flags/assignees`, `PATCH /flags/:id`)
  - Admin-only: `/users` (list/invite/update), `/audit`, `/documents`, `/sync-log`, `/eval`, `/eval/run`, `/eval/history`, `/usage`, `/usage/settings`, `/institutions`
- **Student Study (`/api`):** `/units`, `/briefs`, `/graph/:id`, `/library` (notes/bookmarks/offline), `/quizzes`, `/past-papers`, `/irac/review`, `/flashcards`, `/revision/progress`, `/groups`
- **Lecturer Portal (`/api/lecturer`):** `/overview`, `/classes`, `/v2/assignments`, `/exams`, `/submissions`, `/insights`, `/brief-reviews`, `/materials`, `/announcements`, `/settings`
- **Legal AI & Solo Moot (`/api`):** `/chats`, `/chat/ask`, `/chats/:messageId/flag`, `/moot/sessions`, `/moot/problems`
- **Onus Connect (`/api/connect` & `/api/admin/connect`):**
  - Free: `/profile`, `/profile/verify`, `/profiles/:handle`, `/rooms`, `/rooms/:roomId/join`, `/rooms/:roomId/posts`, `/posts/:postId`, `/posts/:postId/reactions`, `/blocks`, `/reports`, `/leaderboards`, `/challenges`, `/challenges/:id/entries`, `/challenges/:id/entries/:entryId/vote`
  - Paid (`semester_scholar`+ via entitlements): `/peer-reviews`, `/matchmaking/status`, `/matchmaking/join`, `/matchmaking/leave`
  - Admin & Moderator (`/api/admin/connect`): `/reports`, `/rooms`, `/challenges`, `/moderators/:userId`

---

## 4. Security Controls & Test Evidence

- **Password Hashing:** Argon2id (`19 MiB, t=2, p=1`) verified in `tests/lib.test.js` & `tests/auth.test.js`.
- **Sessions & Cookies:** Opaque random session tokens hashed with SHA-256 in DB; `HttpOnly`, `SameSite`, and `__Host-` + `Secure` in production.
- **CSRF & Origin Enforcement:** Double-submit cookie (`onus.csrf` + `X-CSRF-Token`) + strict `Origin` check verified in `tests/csrf.test.js` & `tests/security-phase7.test.js`.
- **RBAC & Admin MFA:** Server-side `requireAuth`, `requireRole`, and `requireMfaVerified` verified across `tests/auth.test.js`, `tests/library-materials.test.js`, `tests/admin-console.test.js`, `tests/lecturer.test.js`, and `tests/security-phase7.test.js`.
- **PDF Upload Security:** PDF-only validation (`%PDF-` signature, MIME, size limits), random R2 keys, quarantine for infected files, and short-lived authorized access verified in `tests/library-materials.test.js`.
- **No Production Leaks:** Helmet headers enabled, stack traces and DB strings suppressed when `NODE_ENV=production` (`tests/errors.test.js`, `tests/security-phase7.test.js`).

---

## 5. Kenyan Data Protection Act (2019) Compliance Notes

- **Implemented Technical Controls:** Data minimisation in DTOs, per-user isolation across notes/flashcards/chats/moot sessions, lecturer student-roster email opt-in redaction (`sharesData`), Onus Connect privacy controls (no direct messages, real name hidden by default, strict opt-in `recruiter_opt_in`, under-18 public profile & recruiter exclusion, server-side link/contact stripping), full data export (`GET /api/me/export`, including Connect records), session revocation + Connect anonymization on deletion request (`DELETE /api/me`), and immutable administrative audit logging (`audit_logs`).
- **Outstanding Organisational & Legal Requirements:** Technical controls alone do not establish legal compliance. Before public launch, the operator must complete ODPC (Office of the Data Protection Commissioner) registration, publish final approved Privacy Policy and Terms of Service notices, appoint a Data Protection Officer/contact, execute Data Processing Agreements with Render/Railway/Cloudflare/AI providers, and enforce scheduled physical purge jobs for suspended/deleted accounts.
