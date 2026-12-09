# Onus AI backend

Express + JavaScript (ES Modules) service for Onus AI. It lives in `backend/` with its own
dependencies so the Lovable-managed frontend build at the repo root is untouched.

There is no TypeScript and no build step. Source files end in `.js`, `package.json` has
`"type": "module"`, and imports use `import` / `export`.

Database access is `mysql2/promise` with hand-written SQL migrations. There is no ORM.

## Local setup

```sh
cd backend
npm install
cp .env.example .env       # fill the DB_* values and SESSION_SECRET
mysql -u root -p -P 3307 -e "CREATE DATABASE IF NOT EXISTS onus CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
npm run db:migrate          # applies database/migrations in order
npm run db:seed:library     # optional: sample academic structure for the Library UI
npm run dev                 # http://localhost:4000
```

Health checks: `GET /healthz` (process only), `GET /readyz` (runs `SELECT 1`), `GET /api/version`.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | `node --watch src/server.js` |
| `npm start` | Run the server |
| `npm test` | Vitest + Supertest (no database needed) |
| `npm run db:migrate` | Apply pending SQL migrations |
| `npm run db:status` | Show applied and pending migrations |
| `npm run db:seed:library` | Seed a sample LLB hierarchy (development only) |

Render:

- Build command: `npm ci`
- Start command: `npm start`
- Health check path: `/healthz`

## Configuration

All variables are documented in `.env.example`. Config is validated at boot and the process exits
with every problem listed. Outside tests, `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` and a
32+ character `SESSION_SECRET` are mandatory. No secret belongs in the repository.

## Layout

```
src/config      validated environment, MySQL pool
src/db          row mappers, migration runner and CLI
src/repositories SQL access per table (parameterised queries only)
src/services    business rules
src/routes      HTTP routes and Zod validation
src/middleware  request id, auth, CSRF, rate limit, errors
src/lib         errors, logging, crypto, TOTP, cookies, DTOs
database        SQL migrations
tests           Vitest + Supertest
```

Migration rules and the ERD live in [`docs/backend/database.md`](../../docs/backend/database.md).
