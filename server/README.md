# Onus AI backend

Express + TypeScript service for Onus AI. It lives in `server/` with its own dependencies so the
Lovable-managed frontend build at the repo root is untouched.

## Local setup

```sh
cd server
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
| `npm run dev` | Watch mode with tsx |
| `npm run build` | `prisma generate` then compile to `dist/` |
| `npm start` | Run the compiled server |
| `npm test` | Vitest (no database needed) |
| `npm run typecheck` | Strict TypeScript check |
| `npm run prisma:migrate:deploy` | Apply committed migrations in production |

## Configuration

All variables are documented in `.env.example`. Config is validated at boot and the process exits
with every problem listed. `DATABASE_URL` and a 32+ character `SESSION_SECRET` are mandatory
outside tests. No secret belongs in the repository.

## Layout

```
src/config      validated environment
src/db          Prisma client
src/lib         errors, logging
src/middleware  request id, error handler, 404
src/routes      HTTP routes
src/modules     feature modules (added in later phases)
prisma          schema and migrations
tests           Vitest + Supertest
```
