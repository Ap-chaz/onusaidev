# Onus AI — Production Deployment & Operations Guide

> **Scope:** Render (Express ES Modules API) · Railway (MySQL 8.4) · Cloudflare R2 (Private PDF Storage)

---

## 1. Backend Hosting — Render

- **Service Type:** Web Service (Node.js LTS `>=22 <25`)
- **Root Directory:** `backend`
- **Build Command:**
  ```bash
  npm ci
  ```
- **Pre-Deploy Command (Migrations):**
  ```bash
  npm run db:migrate
  ```
- **Start Command:**
  ```bash
  npm start
  ```
- **Health Check Path:** `/healthz` (liveness) and `/readyz` (MySQL pool readiness check)

### Required Render Environment Variables

Never commit real credentials to git. Use placeholders from [backend/.env.example](file:///c:/Users/USER/OneDrive/Desktop/OnusAi/onusaidev/backend/.env.example):

| Variable | Purpose | Production Guidance |
|---|---|---|
| `NODE_ENV` | Runtime mode | `production` |
| `PORT` | HTTP port | Set by Render (`10000` default) |
| `TRUST_PROXY` | Proxy hops | `1` (required behind Render TLS terminator for `req.ip` & secure cookies) |
| `SESSION_SECRET` | Cookie/TOTP crypto secret | High-entropy random secret (`>= 32` chars) |
| `CORS_ORIGINS` | Allowed frontend origins | Exact HTTPS origins, e.g. `https://app.onus.ac.ke` |
| `APP_ORIGIN` | Primary frontend origin | Exact HTTPS origin used in verification/reset emails |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Railway MySQL 8.4 public proxy | Use Railway's external TCP proxy host & port (**do not** use `.railway.internal`) |
| `DB_SSL`, `DB_SSL_VERIFY` | MySQL TLS | `true` / `true` |
| `ADMIN_MFA_REQUIRED` | Mandatory Admin TOTP | `true` |
| `STORAGE_DRIVER` | PDF storage driver | `r2` |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Cloudflare R2 private bucket | Scoped R2 API token credentials |
| `CLAMAV_HOST`, `CLAMAV_PORT` | Malware scanning daemon | Required in production; uploads fail closed if unavailable |
| `SIGNED_URL_TTL_SECONDS` | Short-lived PDF URL TTL | `60` (`15`–`300`) |
| `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` | Model provider abstraction | `grounded` (zero external cost), `openrouter` (e.g. `meta-llama/llama-3.3-70b-instruct:free`), or `openai` |

---

## 2. Database Hosting — Railway (MySQL 8.4)

### External Connectivity from Render
Render services run outside Railway's private network. Enable Railway's **Public Networking (TCP Proxy)** on the MySQL 8.4 service and configure Render with the public host/port and `DB_SSL=true`.

### Migrations
- Migrations live in `backend/database/migrations/001_*.sql` through `011_*.sql` and are tracked in `schema_migrations`.
- Check status before applying:
  ```bash
  npm run db:status
  npm run db:migrate
  ```
- Never edit an already-applied migration file; create a new numbered `.sql` file instead.

### Backup & Recovery Procedure
1. **Automated Backups:** Enable Railway scheduled daily snapshots/backups on the MySQL volume.
2. **Manual Logical Backup (`mysqldump`):**
   ```bash
   mysqldump --host=<RAILWAY_TCP_HOST> --port=<RAILWAY_TCP_PORT> --user=<USER> --password --ssl-mode=REQUIRED --single-transaction --routines --triggers onus_ai > backup-$(date +%F).sql
   ```
3. **Recovery Drill:**
   - Restore snapshot or import dump into a staging MySQL 8.4 database first (`mysql --ssl-mode=REQUIRED < backup.sql`).
   - Run `npm run db:status` and `/readyz` against staging before switching production DNS or Render `DB_HOST`.

---

## 3. File Storage — Cloudflare R2 (Private Bucket)

1. Create a **private** R2 bucket (keep `r2.dev` public access and custom public domains **disabled**).
2. Create an R2 API token scoped strictly to `Object Read & Write` on that single bucket.
3. Configure lifecycle rules:
   - Expire `quarantine/` prefixes after 30 days.
   - Retain deleted material objects per institutional retention schedule before permanent purge.
4. All student previews and downloads are authorized server-side (checking session, publication status, and active premium entitlements) and served via short-lived presigned URLs (`SIGNED_URL_TTL_SECONDS=60`) or authenticated streaming.

---

## 4. Frontend Hosting (Vite)

Set production environment variables before building the frontend (`npm run build`):
- `VITE_USE_MOCK_API=false`
- `VITE_API_BASE_URL=https://api.onus.ac.ke`
- `VITE_AUTH_API_MODE=live`
- `VITE_LIBRARY_API_MODE=live`
- `VITE_ADMIN_API_MODE=live`
- `VITE_STUDY_API_MODE=live`
- `VITE_LECTURER_API_MODE=live`
- `VITE_AI_API_MODE=live`
