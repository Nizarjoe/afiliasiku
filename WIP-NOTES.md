# WIP notes — spike dihentikan (hold kedua)

Status: **HOLD**. Pemilik mengubah arah lagi: **semuanya di Cloudflare dan gratis**. Tanpa Supabase. Tanpa VPS. Pekerjaan yang bergantung pada Supabase atau VPS dihentikan. Pull request tidak dibuka.

Tanggal catatan: 27 November 2026 (UTC). Branch: `cursor/spike-hold-wip-259f`.

## Arah yang sudah ditinggalkan

1. **Workers Paid + Workflows + Supabase** (`ARSITEKTUR-CLOUDFLARE.md`, spike S1–S8). Tidak dikerjakan.
2. **Rp0 dengan Supabase Free + VPS Rumahweb** (dokumen arsitektur sempat disetujui di percakapan, file `docs/ARSITEKTUR-GRATIS.md` **tidak pernah ditulis ke repo**). Scaffold Supabase CLI sempat dimulai, lalu dihentikan. Bukan keputusan yang berlaku.

## Yang ada di repo

Tidak ada kode aplikasi, tes, Worker, atau angka ukur.

- `README.md` — judul saja.
- `supabase/config.jsonc` — hasil `supabase init` (CLI 3.4.0) dengan suntingan lokal yang sekarang **tidak dipakai**: `project_id` afiliasiku, `enable_signup` false, TOTP enroll/verify nyala, `auto_expose_new_tables` false, `site_url` `http://127.0.0.1:5173`.
- `supabase/migrations/20261127204200_init_core.sql` — file kosong dari `supabase migration new`. Tidak ada tabel, RLS, atau RPC.
- `supabase/seed.sql` — komentar saja.
- `supabase start` di mesin agen **gagal** (`permission denied` ke Docker socket). Tidak ada database yang naik. Tidak ada akun eksternal dan tidak ada deploy.

## Yang sudah diukur

Tidak ada. Tidak ada build, ukuran bundle, CPU, latensi, tes crash, atau Auth.

## Reusable tanpa Supabase

**Belum ada modul yang ditulis.** Yang berikut reusable sebagai logika (bukan sebagai SQL Supabase, PostgREST, atau Edge Function):

| Bagian | Tanpa Supabase |
|---|---|
| AES-256-GCM | Web Crypto di Worker: IV 12 byte, tag 128 bit, `key_id`, rotasi V1→V2, `timingSafeEqual`. Kunci dari secret Worker. Tidak butuh Postgres. |
| State machine `publish_state` | Fase `claimed` → `container_created` → `upload_session` → `upload_done` → `publish_requested` → `published`, plus `needs_verification`. Aturan: tulis penanda sebelum panggilan yang tidak idempoten; saat retry, rekonsiliasi, jangan memanggil ulang secara buta. Penyimpanan bisa D1/KV/DO, bukan tabel Supabase. |
| Anti-spam per hari WIB | Hari dihitung di `Asia/Jakarta` walaupun cron Cloudflare UTC: maks posting per hari per platform, jeda minimum, ulang produk, tolak caption identik, wajib konten + pengungkapan affiliate. Murni aturan kalender. |
| Adapter platform | Kontrak TS per platform (IG, FB Page, Threads, YouTube, Telegram, dan sisanya manual). Tidak terikat host. |
| Upload YouTube resumable | Chunk 8 MiB, `Content-Range`, jawaban 308, probe `bytes */N`, session URI disimpan sebelum chunk pertama, lanjut setelah putus, satu video. Di Worker: stream + `FixedLengthStream`, bukan buffer satu file. Batas Workers Free (CPU 10 ms, 50 subrequest, tidak ada proses panjang) tetap mengikat dan belum diukur. |

Yang **tidak** reusable apa adanya karena mengikat Supabase atau VPS: RLS/`auth.uid()`/AAL2 JWT, RPC `create_schedule` / `record_click` / `import_rows`, `FOR UPDATE SKIP LOCKED` lewat koneksi Postgres, Edge Function `oauth-start`/`oauth-callback`, Storage TUS, `supabase-js`, role `service_role`, dan worker Docker di VPS.

## Berikutnya

Menunggu arsitektur Cloudflare gratis (tanpa Supabase, tanpa VPS). Jangan melanjutkan scaffold di `supabase/`.
