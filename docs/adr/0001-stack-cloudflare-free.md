# ADR 0001: Cloudflare Free stack

Date: 2026-12-01

## Decision

AfiliasiKu C1–C8 runs as one Worker (`afiliasiku`) plus a Vite React 19 static SPA. Hono routes the API. Drizzle talks to D1. Bindings: D1 (`afiliasiku-db`, plus `afiliasiku-dev` for restore), R2 (`afiliasiku-media`), KV (bio snapshot), Analytics Engine (clicks), two Workflows, and cron `* * * * *` plus `0 * * * *`.

Zod 4 validates HTTP bodies, env vars, platform responses, and loose JSON. TypeScript is strict and `any` is a lint error.

Tests use `@cloudflare/vitest-plugin` (the current name of the Workers Vitest pool; `@cloudflare/vitest-pool-workers` is deprecated and does not track Wrangler 4). Platform HTTP, the Access JWKS, the D1 export API, and the R2 S3 endpoint are mocked. Nothing is deployed.

## Why

The owner asked for Cloudflare only, Workers Free, and a USD 0 bill. Static assets stay off the Worker (`run_worker_first` is not set) so asset hits do not consume the 100,000 request/day quota. `/api/*` is still invoked for client `fetch` because those requests are not navigations.

## Consequences

- No Supabase, VPS, Workers Paid `limits`, Images, Stream, or R2 Infrequent Access.
- The boolean `run_worker_first: true` is rejected by `audit:secrets`. A path array was not added. The OAuth callback page is an SPA route that posts to `/api/admin/oauth/callback`. Whether the Access cookie is present on that same-origin fetch is a C9 check.
- Local Vitest does not enforce the 10 ms CPU limit. CPU time is not measured in this spike.
