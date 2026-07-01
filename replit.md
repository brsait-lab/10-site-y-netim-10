# Site Yönetim — Site Management Platform

A comprehensive site/residential complex management platform with a mobile app (Expo/React Native) and an API server (Express + PostgreSQL).

## Run & Operate

- **API Server** runs on port 3000 — handles REST + Socket.IO WebSocket
- **Mobile App** (Expo) runs on port 5000 — web preview + Expo Go QR for mobile
- `pnpm install` — install all workspace dependencies
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- Required env: `DATABASE_URL` — Postgres connection string (auto-set by Replit)

## Yeni Workspace Kurulumu (Fork / Kopyalama)

Workspace fork'landığında `REPLIT_DEV_DOMAIN` değişir. EAS build öncesi şunu çalıştırın:

```bash
cd artifacts/mobile && pnpm run setup-workspace
```

Bu komut `eas.json`'daki `EXPO_PUBLIC_API_URL`'i mevcut workspace domain'i ile günceller.

**API Server** workflow otomatik olarak şunları yapar (manuel işlem gerekmez):
1. Redis'i başlatır
2. `prisma generate` + `prisma db push` ile DB'yi hazırlar
3. TypeScript'i derler ve sunucuyu başlatır

`DATABASE_URL` Replit tarafından otomatik olarak sağlanır.

## Stack

- pnpm workspaces, Node.js 20, TypeScript 5.9
- API: Express 5, Socket.IO, BullMQ + Redis
- DB: PostgreSQL + Prisma (schema/migrations) + Drizzle ORM (runtime queries)
- Mobile: Expo ~54, Expo Router, React Native 0.81, TanStack Query
- Validation: Zod
- API codegen: Orval (from OpenAPI spec in `lib/api-spec`)
- Build: esbuild (ESM bundle for API)

## Where things live

- `artifacts/api-server/` — Express API server source
- `artifacts/api-server/src/index.ts` — server entry point
- `artifacts/api-server/prisma/schema.prisma` — database schema (source of truth)
- `artifacts/mobile/` — Expo mobile app
- `artifacts/mobile/app/` — Expo Router screens
- `artifacts/mobile/scripts/setup-workspace.js` — EAS URL güncelleme scripti
- `lib/api-spec/` — OpenAPI spec (source of truth for API contracts)
- `lib/api-client-react/` — generated React Query hooks
- `lib/api-zod/` — generated Zod schemas
- `lib/db/` — Drizzle ORM schema (used for simple runtime queries)

## Architecture decisions

- Prisma is used for schema migrations (`prisma db push`); Drizzle is used for runtime query building
- Redis is started inline by the API dev script; BullMQ degrades gracefully if Redis is unavailable
- JWT-based auth (custom, not an external provider) — JWT_SECRET/SESSION_SECRET/IBAN_SECRET have dev fallbacks but must be set in production
- The mobile Metro dev server proxies `/api/*` requests to the API server at localhost:3000
- External API URL: `https://{REPLIT_DEV_DOMAIN}/api/*` → Metro proxy → Express:3000
- The `3000-{domain}` port-subdomain URL is NOT externally accessible; always use the base domain
- Socket.IO uses a single-instance mode by default; set `REDIS_ADAPTER_ENABLED=true` for multi-instance scaling

## Product

Site management platform for residential complexes / gated communities. Features:
- User management (residents, admin, security, merchants)
- Payment & expense tracking
- Package delivery tracking
- Vendor management
- Real-time chat (Socket.IO)
- Push notifications

## User preferences

_Populate as you build._

## Gotchas

- Always run `pnpm exec prisma generate` before `pnpm run build` for the API server
- JWT_SECRET, SESSION_SECRET, IBAN_SECRET: dev fallbacks are active in development but required in production
- R2 (file uploads) is optional — missing config causes URL-paste mode only, not a crash
- Sentry is optional — missing DSN disables error tracking without crashing
- The `onlyBuiltDependencies` list in `pnpm-workspace.yaml` controls which packages run post-install scripts
- `eas.json` has a hardcoded `EXPO_PUBLIC_API_URL` — run `setup-workspace` after forking
- External API calls go through Metro proxy (port 80), NOT directly to port 3000

## Pointers

- DB schema changes: edit `artifacts/api-server/prisma/schema.prisma`, then the dev workflow runs `prisma db push` automatically
- API contract changes: edit `lib/api-spec/`, then run codegen to update hooks and Zod schemas
- EAS build URL: run `cd artifacts/mobile && pnpm run setup-workspace` to sync with current domain
