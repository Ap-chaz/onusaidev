# Onus AI backend

Express + JavaScript (ES Modules) service for Onus AI. It lives in `backend/` with its own
dependencies so the Lovable-managed frontend build at the repo root is untouched.

There is no TypeScript and no build step. Source files end in `.js`, `package.json` has
`"type": "module"`, and imports use `import` / `export`.

## Local setup

```sh
cd backend
npm install
cp .env.example .env       # fill DATABASE_URL and SESSION_SECRET
npm run prisma:generate
npm run prisma:migrate:dev  # creates the database tables
npm run dev                 # http://localhost:4000
```

Health checks: `GET /healthz` (process only), `GET /readyz` (runs `SELECT 1`), `GET /api/version`.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | `node --watch src/server.js` |
| `npm start` | Run the server |
| `npm test` | Vitest + Supertest (no database needed) |
| `npm run prisma:migrate:deploy` | Apply committed migrations in production |

Render:

- Build command: `npm ci && npm run prisma:generate`
- Start command: `npm start`
- Health check path: `/healthz`

## Configuration

All variables are documented in `.env.example`. Config is validated at boot and the process exits
with every problem listed. `DATABASE_URL` and a 32+ character `SESSION_SECRET` are mandatory
outside tests. No secret belongs in the repository.

## Layout

```
src/config      validated environment
src/db          Prisma client
src/lib         errors and logging
src/middleware  request id, error handler, 404
src/routes      HTTP routes
prisma          schema and migrations
tests           Vitest + Supertest
```

Feature modules (controllers, services, validators) are added inside `src/` as each phase lands.
