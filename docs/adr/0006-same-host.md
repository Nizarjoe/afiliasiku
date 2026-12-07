# ADR 0006: Satu host untuk aplikasi, halaman hukum, dan callback OAuth

Date: 2026-12-07

## Status

Proposed. Tidak ada yang di-deploy. Proyek Pages `afiliasiku` di https://afiliasiku.pages.dev tidak diubah.

## Konteks

Halaman `/privacy` dan `/data-deletion` sudah hidup di Pages milik rekan. TikTok dan Pinterest menolak redirect URI yang host-nya berbeda dari situs yang diajukan. Callback yang wajib satu host: `/auth/tiktok/callback` dan `/auth/pinterest/callback`.

## Keputusan

Satu Worker `afiliasiku` dengan static assets.

- `/api/*` dan `/auth/*` ditangani Worker sebelum aset.
- SPA (demo yang sudah disetujui) dan `privacy.html` / `data-deletion.html` ikut bundle aset.
- Worker memetakan `/privacy` dan `/data-deletion` ke berkas HTML itu, supaya perayap Meta/Pinterest membaca HTML tanpa JavaScript.
- `run_worker_first` tetap tidak diaktifkan. Hanya jalur API, OAuth, dan dua halaman hukum yang masuk Worker.

Pages Functions tidak dipilih. Cron, Workflows, D1, dan R2 sudah hidup di Worker spike. Memecahnya menambah dua runtime untuk kuota Free yang sama.

## Migrasi nanti (bukan bagian dari PR ini)

1. Jangan sentuh proyek Pages yang sedang hidup.
2. Setelah pemilik siap, deploy Worker ini ke host yang sama dengan redirect URI yang didaftarkan.
3. Daftarkan `https://<host>/auth/tiktok/callback` dan `https://<host>/auth/pinterest/callback`.
4. Ajukan URL privasi `https://<host>/privacy` hanya setelah teks disetujui pemilik.
5. Baru setelah itu, hentikan proyek Pages lama. Sampai saat itu, https://afiliasiku.pages.dev tetap sumber yang sedang tayang.

## Konsekuensi

Cookie Access pada callback bergantung pada kebijakan Access di host yang sama. State OAuth sekali pakai dan PKCE tetap diperiksa di Worker, termasuk bila header JWT tidak diteruskan router aset.
