# Database, migrations and ERD

Database: MySQL 8.4. Access: `mysql2/promise` with one reusable pool. No ORM.

## 1. Tables (identity foundation, Phase 2–3)

| Table | Purpose | Key constraints |
| --- | --- | --- |
| `institutions` | root of the academic hierarchy | unique `slug` |
| `users` | accounts and profile fields | unique `email`; FK `institution_id` → `institutions` |
| `sessions` | opaque cookie sessions | unique `token_hash`; FK `user_id`, cascade delete |
| `password_reset_tokens` | single-use reset links | unique `token_hash`; FK `user_id`, cascade |
| `email_verification_tokens` | single-use verification links | unique `token_hash`; FK `user_id`, cascade |
| `mfa_recovery_codes` | admin recovery codes | unique `code_hash`; FK `user_id`, cascade |
| `audit_logs` | administrative and security trail | FK `actor_id` → `users`, `ON DELETE SET NULL` |

All tables use InnoDB, `utf8mb4`, `DATETIME(3)` timestamps, and 36-character UUID primary keys.
`audit_logs` uses `BIGINT UNSIGNED AUTO_INCREMENT`.

## 2. ER diagram

```mermaid
erDiagram
  INSTITUTIONS ||--o{ USERS : "has"
  USERS ||--o{ SESSIONS : "opens"
  USERS ||--o{ PASSWORD_RESET_TOKENS : "requests"
  USERS ||--o{ EMAIL_VERIFICATION_TOKENS : "verifies"
  USERS ||--o{ MFA_RECOVERY_CODES : "owns"
  USERS ||--o{ AUDIT_LOGS : "acts in"

  INSTITUTIONS {
    char36 id PK
    varchar160 name
    varchar120 slug UK
    varchar60 country
  }
  USERS {
    char36 id PK
    varchar191 email UK
    varchar255 password_hash
    varchar160 full_name
    varchar20 role
    varchar20 status
    datetime3 email_verified_at
    char36 institution_id FK
    tinyint1 mfa_enabled
    varchar255 mfa_secret
    int failed_login_count
    datetime3 locked_until
  }
  SESSIONS {
    char36 id PK
    char36 user_id FK
    char64 token_hash UK
    datetime3 expires_at
    datetime3 revoked_at
    datetime3 mfa_verified_at
  }
  PASSWORD_RESET_TOKENS {
    char36 id PK
    char36 user_id FK
    char64 token_hash UK
    datetime3 expires_at
    datetime3 used_at
  }
  EMAIL_VERIFICATION_TOKENS {
    char36 id PK
    char36 user_id FK
    char64 token_hash UK
    datetime3 expires_at
    datetime3 used_at
  }
  MFA_RECOVERY_CODES {
    char36 id PK
    char36 user_id FK
    char64 code_hash UK
    datetime3 used_at
  }
  AUDIT_LOGS {
    bigint id PK
    char36 actor_id FK
    varchar160 actor_label
    varchar80 action
    varchar60 target_type
    varchar64 target_id
    varchar500 detail
    varchar10 outcome
    datetime3 created_at
  }
```

Phase 4 adds the academic tree (`programmes → academic_years → semesters → units → materials`) and
file/entitlement tables. They will be new numbered migrations, not edits of the files above.

## 3. Migration runner

- Files live in `backend/database/migrations/`, named `NNN_description.sql`.
- The runner reads files in filename order and keeps a `schema_migrations` table
  (`id` = filename, `applied_at`).
- `npm run db:migrate` applies only pending files and records each one after it succeeds.
- `npm run db:status` lists applied and pending files without changing anything.
- The runner never resets, drops or recreates data. There is no automatic rollback.
- Each migration opens with `CREATE TABLE IF NOT EXISTS` so a fresh database and a database from
  the earlier Prisma prototype can both be brought forward safely.
- MySQL commits DDL immediately. If a file fails halfway, fix the cause and add a new migration;
  do not edit a file that has already been recorded.

### Adding a migration

1. Create `database/migrations/006_short_description.sql`.
2. Write forward-only SQL with explicit foreign keys and indexes.
3. Run it against a **development** database: `npm run db:migrate`.
4. Check: `npm run db:status` shows it as applied.
5. Commit the SQL file together with the code that uses it.

Production applies migrations with the same command during a controlled release, before the new
version starts. Back up first.

### Rollback and recovery

There is no down-migration. Recovery is a restored backup plus forward migrations. Take a backup
before every production migration:

```sh
mysqldump --single-transaction --routines --triggers -h HOST -P PORT -u USER -p DATABASE_NAME > backup.sql
```

## 4. Query rules

- `pool.execute()` with `?` placeholders only. No value is ever concatenated into SQL.
- Dynamic `WHERE` clauses build a fixed set of clauses; values stay parameterised.
- Column names in updates come from a hard-coded allowlist, never from a request body.
- Multi-statement work (for example a future upload plus file record) must use one connection,
  `beginTransaction`, `commit` / `rollback`, and `release()` in `finally`.
- Pool size is `DB_POOL_SIZE` (default 10). One pool per process; closing it on shutdown.
- TLS is on when `DB_SSL=true`; `DB_SSL_VERIFY` controls certificate verification.

## 5. Retention and data protection

- Sessions and single-use tokens are deleted with the user (`ON DELETE CASCADE`).
- Audit rows keep their actor label after a user is deleted (`ON DELETE SET NULL`), so the trail
  survives, while personal data is minimised.
- Account deletion in Phase 3 suspends the account and revokes sessions. Physical deletion and
  retention periods are decided before Phase 4 leaves the development environment.
