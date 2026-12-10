# Phase 4 — Onus Academic Library

Status: **complete** (Step 1: academic hierarchy + Step 2: materials, PDF uploads, storage, and entitlements).

Branch: `freebuff/9b2caa9deec6812b5727bb3b`.

## Step 1 — Academic hierarchy

### Implemented

- Tables for institution → programme → academic year → semester → unit, with foreign keys and
  uniqueness at each level.
- Student/lecturer read endpoints for the whole chain. Every read needs a session.
- Admin-only creation endpoints. Hidden buttons are not enough: the server checks `ADMIN` and an
  MFA-verified session on every write.
- Slug and code normalisation, duplicate handling (409), parent existence checks (404), strict
  Zod bodies that reject unknown fields.
- Audit entries for every create action.
- No delete or update yet, on purpose: materials must not be orphaned before those rules exist.

### Database changes

Migration `006_academic_structure.sql`:

| Table | Keys |
| --- | --- |
| `academic_programmes` | unique `(institution_id, slug)`, FK institution |
| `academic_years` | unique `(programme_id, year_number)`, FK programme |
| `semesters` | unique `(year_id, semester_number)`, FK year |
| `units` | unique `(semester_id, code)`, FK semester, index on `code` |

Apply with `cd backend && npm run db:migrate`.

### Endpoints

Student / lecturer (session required):

```
GET /api/library/institutions
GET /api/library/programmes?institutionId=
GET /api/library/years?programmeId=
GET /api/library/semesters?yearId=
GET /api/library/units?semesterId=
GET /api/library/units/:id
```

Admin (session + ADMIN + MFA verified):

```
POST /api/admin/library/institutions   { name, slug, country? }
POST /api/admin/library/programmes     { institutionId, name, slug, awardLevel? }
POST /api/admin/library/years          { programmeId, yearNumber }
POST /api/admin/library/semesters      { yearId, semesterNumber }
POST /api/admin/library/units          { semesterId, code, title, description? }
```

### Tests run

`cd backend && npm test` → **69 passed, 10 files**, including `tests/library.test.js`:

- admin creates the whole chain and a student reads every level;
- duplicate slug → 409;
- unknown parent → 404;
- no session → 401; student and lecturer cannot write → 403, but can read → 200;
- unknown field and malformed slug → 400;
- audit rows exist for each create.

These tests use in-memory repositories; the migration has been applied on the developer machine
(5 applied at that point). The new `006` migration still needs `npm run db:migrate` there.

### Frontend integration (auth + hierarchy)

Two per-module switches were added so only the finished backend sections go live; every other
screen stays on demo data:

```
VITE_API_BASE_URL=http://localhost:4000
VITE_AUTH_API_MODE=live
VITE_LIBRARY_API_MODE=live
```

- **Auth** (`src/services/api.ts`): `me`, `login`, `register`, `logout`, `forgotPassword` and
  `updateProfile` call the Express service. The adapter reads the CSRF cookie/token pair before
  every unsafe request, sends `credentials: "include"`, unwraps `{ user }`, and maps the backend
  user to `UserProfile` (`role`, `language`, `subscriptionTier` lower case). A 401 from `/api/auth/me`
  means anonymous. Demo buttons are hidden while auth is live.
- **Library hierarchy** (`src/services/library-api.ts`): `getProgrammes`, `getYears`,
  `getSemesters` and `getAcademicUnits` call the backend and map rows to the existing DTOs
  (`title` → `name`, `yearNumber` → `number`, `awardLevel` → `level`, `sample: false`). Materials,
  uploads, saved items and entitlements still use the mocks.
- Backend list endpoints now accept optional parent filters, and unit rows include `programmeId`
  and `yearId` through joins, because the screens build one tree from flat lists.
- The signup form now asks for at least 12 characters, matching the server policy.

Both switches must be live together: the hierarchy endpoints need the session cookie that only the
live login sets.

The frontend must be an allowed origin, or the browser blocks every call ("Failed to fetch"). Put
the port the dev server prints in `backend/.env`:

```
CORS_ORIGINS=http://localhost:3000,http://localhost:8080
APP_ORIGIN=http://localhost:8080
```

Restart the backend after you change it.

### Not yet done

- Materials metadata and publication states.
- PDF upload, private R2 storage, malware-scan hook.
- Premium entitlements, saved materials, downloads.
- The live hierarchy and auth flows have **not** been exercised against MySQL from this
  workspace (no database here). They must be tested in the browser on the developer machine.
- Materials, uploads and downloads are still mock data in the UI, so the demo badge stays.

## Step 2 — Materials, PDF uploads, storage, and entitlements

### Implemented

- Migration `007_library_materials.sql`: `file_objects`, `materials`, `material_versions`, `saved_materials`, `entitlements`, and `material_access_events`.
- Multipart PDF upload staging (`src/middleware/upload.js`) into `backend/uploads/` (always cleaned up before HTTP responses return), PDF magic-byte/EOF validation (`src/utils/pdf.js`), malware scanning (`src/integrations/scanner.js` with EICAR detection, ClamAV TCP `INSTREAM` support, and fail-closed production check), and private storage (`src/integrations/storage.js` supporting Cloudflare R2 presigned URLs or private local files behind HMAC-signed short-lived URLs).
- Student/lecturer endpoints (`src/routes/library.js`): list/filter/search/paginate published materials, material details, authorised preview/download signed URLs, saved materials (`GET/PUT/DELETE`), and entitlements (`GET`).
- Admin endpoints (`src/routes/admin-library.js`): overview stats, list all states, upload PDF, edit metadata, replace PDF file (versioned), publish/unpublish/archive/soft-delete, upload/scan history, access event history, and grant/revoke entitlements.
- Frontend cutover (`src/services/library-api.ts`, `src/services/http.ts`, and `src/components/library/*`): `VITE_LIBRARY_API_MODE=live` switches hierarchy, materials, XHR upload progress, signed previews/downloads, saved items, and entitlements to Express, while other platform modules stay on demo data.

### Tests run

- `cd backend && npm test` → **73 passed, 11 files** (including `tests/library-materials.test.js`).
- `npx tsc --noEmit` → **0 errors**.
- `npm test` (frontend) → **38 passed, 5 files**.
- `cd backend && npm run db:migrate` → `007_library_materials.sql` applied on MySQL `8.4.13`.
