---
name: Prisma schema management in this monorepo
description: How to correctly apply schema changes for api-server's database — avoid the legacy drizzle package
---

The actual production database schema for `artifacts/api-server` is managed via **Prisma migrations** (`artifacts/api-server/prisma/migrations/`, applied with `pnpm exec prisma migrate dev --name <name>` run from inside `artifacts/api-server`, using `prisma.config.ts`).

There is a separate `@workspace/db` package (`lib/db/`) using **drizzle-kit** with its own mostly-empty schema (`lib/db/src/schema/index.ts`). Do NOT run `pnpm --filter @workspace/db run push` expecting it to affect the Prisma-managed tables — it targets an unrelated/legacy drizzle schema and can prompt destructive confirmations (e.g. dropping `_prisma_migrations`) against the same physical database.

**Why:** Running the drizzle push once triggered an interactive TTY prompt to delete the `_prisma_migrations` table (10 rows) — a data-loss risk — because drizzle and Prisma point at the same DATABASE_URL but track schema differently.

**How to apply:** For any new Prisma model/field, edit `artifacts/api-server/prisma/schema.prisma`, then run `pnpm exec prisma migrate dev --name <descriptive_name>` (no `--skip-seed` flag — not supported) from `artifacts/api-server`, followed by `pnpm exec prisma generate` if the client isn't picked up automatically by migrate dev's postinstall hook. Never touch `lib/db`/drizzle for api-server schema changes.
