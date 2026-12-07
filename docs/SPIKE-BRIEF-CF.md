# Spike brief: AfiliasiKu on Cloudflare Free (C1–C8, local only)

Repo: `Nizarjoe/afiliasiku` (private). Design source of truth: `ARSITEKTUR-CLOUDFLARE-GRATIS.md` v2 (Bahasa Indonesia; sections 2–8 and 14). Product brief: `BRIEF-WOWO.md` (adapters, anti-spam rules §6, security §7, acceptance criteria §8). Date: 28 Nov 2026 WIB.

This copy is the brief the owner approved for the local spike. The branch that carries the implementation is `cursor/spike-cf-free-c1-c8-0377`. Do not deploy. Do not push to `main`.

## Hard rules

- Local only. Use `wrangler dev` / Miniflare and the Workers Vitest integration. Do not deploy, do not create Cloudflare resources, and do not call real platform APIs. Mock Meta Graph (IG, FB Page, Threads), YouTube resumable upload, Telegram Bot API, the Access JWKS, and the R2 S3 endpoint.
- Target plan is Workers Free: 10 ms CPU per request, step or cron run; 50 external + 1,000 internal subrequests; 128 MB memory. Never buffer whole media files in memory.
- Paid features are forbidden: Workers Paid settings (`limits.cpu_ms`, `limits.subrequests`), Images, Stream, `run_worker_first`, R2 Infrequent Access.
- No secrets in the repo, the bundle, or logs. CI greps `dist/` and source for key patterns.
- Do not touch any Worker named `affiliate-fullstack` or D1 `affiliate-db`.

## Done when

C1–C8 from the architecture section 14 pass locally: CI green, Access 401 tests, one rejecting test per anti-spam rule, crash-per-phase with no double post, R2 presign and guardrails, YouTube 8 MiB resume, Telegram send paths, backup/restore. C9 is not started.
