# AfiliasiKu

Local spike for the Cloudflare Free design (Workers, D1, R2, Access JWT, Cron, Workflows). Nothing in this repo is deployed.

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm dry-run
```

`pnpm dev` runs `wrangler dev` against local bindings. Vars in `wrangler.jsonc` are obvious test placeholders. Do not put real tokens in the repo.

Design: `docs/ARSITEKTUR-CLOUDFLARE-GRATIS.md`. Decisions: `docs/adr/`. Threat notes: `docs/STRIDE.md`.
