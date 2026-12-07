# AfiliasiKu

Alat satu pemilik untuk katalog Shopee, caption, dan jadwal posting. Berjalan di Cloudflare Free: Worker, aset statis, D1, R2, KV, Cron, Workflows, Access, Workers AI. Tidak ada Workers Paid, Supabase, atau VPS.

SPA-nya adalah papan demo yang sudah disetujui (`demo/`). Worker di `src/` yang mengerjakan antrian, bot Telegram, feed CSV, dan OAuth.

Belum di-deploy. `account_id` di `wrangler.jsonc` adalah akun Watsstudioo. Placeholder di berkas itu hanya untuk tes.

## Perintah lokal

```bash
pnpm install
pnpm exec wrangler d1 migrations apply afiliasiku-db --local
pnpm dev
pnpm test
pnpm lint
pnpm typecheck
pnpm audit:slop
pnpm audit:secrets
pnpm build
pnpm dry-run
```

`pnpm check` menjalankan rangkaian itu. `pnpm dry-run` adalah `wrangler deploy --dry-run` dan tidak menerbitkan Worker.

`pnpm test:e2e` menjalankan Playwright terhadap SPA dengan API tiruan. Butuh peramban Playwright (`pnpm exec playwright install chromium`).

Vitest memperingatkan bahwa binding `AI` di Wrangler bersifat remote. Rangkaian tes tidak memanggil model. Jangan menjalankan `wrangler dev` ke akun sungguhan dengan model yang meminta metode bayar.

Nilai sungguhan tidak masuk repo. Salin `.dev.vars.example` menjadi `.dev.vars` (sudah diabaikan git) atau pakai `wrangler secret put <NAMA>` nanti. Arti tiap nama ada di `docs/SETUP-AKUN.md`.

## Binding

| Binding | Sumber |
|---|---|
| `DB`, `DEV_DB` | D1 `afiliasiku-db`, `afiliasiku-dev` |
| `MEDIA` | R2 `afiliasiku-media` |
| `BIO` | KV snapshot bio |
| `ANALYTICS` | Analytics Engine klik |
| `PUBLISH_WORKFLOW` | penerbit |
| `BACKUP_WORKFLOW` | cadangan D1 |
| `FEED_WORKFLOW` | impor CSV per langkah |
| `AI` | Workers AI |

Cron `* * * * *` mengklaim jadwal. Cron `0 * * * *` mengingatkan token, kuota, dan cadangan 00:00 WIB.

## Alur yang sudah disambungkan

- Bot Telegram `POST /api/hooks/telegram` menyimpan tautan produk panjang. Tautan pendek tidak dibuka.
- Caption lewat binding `AI`. Hash yang sama ditolak. Kuota habis memakai template dan tanda tinjau.
- Draf minggu di `/minggu`. Hanya batch yang disetujui yang masuk `schedules`.
- X dan WhatsApp: tombol salin. Tidak ada API X.
- TikTok: OAuth `/auth/tiktok/callback`, unggah inbox `FILE_UPLOAD` per chunk.
- Pinterest: adapter dan `/auth/pinterest/callback`, mati sampai `PINTEREST_ENABLED=true`.
- CSV Product Feed diunggah ke R2, diurai di langkah Workflow.
- Pola tautan `an_redir` ada di modul terpisah. Belum terverifikasi untuk akun pemilik.

## Halaman hukum

`/privacy` dan `/data-deletion` dilayani dari aset Worker yang sama. Proyek Pages https://afiliasiku.pages.dev tidak diubah. Rencana host ada di `docs/adr/0006-same-host.md`.

## CPU

Tes lokal menandai parser CSV kecil dan perencana chunk di bawah 15 ms jam dinding. Itu bukan meter CPU Workers. Yang berisiko di produksi: menyalin gambar feed (dibatasi 512 KB), streaming video 8–10 MB per langkah, dan waktu model AI. I/O tidak dihitung; menyalin byte di JavaScript dihitung. Gerbang ukur di akun asli tetap perlu sebelum video otomatis diandalkan.

## Dokumen

- `docs/SETUP-AKUN.md` — secret dan langkah akun
- `docs/adr/` — keputusan
- `docs/STRIDE.md` — catatan ancaman
- `docs/ARSITEKTUR-CLOUDFLARE-GRATIS.md` — batas Free
