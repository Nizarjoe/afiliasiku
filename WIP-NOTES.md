# WIP notes — spike dihentikan

Status: **HOLD**. Pemilik mengubah arah: arsitektur harus didesain ulang agar berjalan sepenuhnya di **paket gratis** (tanpa Workers Paid, tanpa Supabase Pro), dan kemungkinan besar **tanpa Next.js SSR di Workers**. Tidak ada item spike baru yang dilanjutkan. Pull request belum dibuka.

Tanggal catatan: 27 November 2026 (UTC).

## Yang sudah dikerjakan

Tidak ada kode aplikasi, migrasi, tes, atau konfigurasi Worker yang masuk ke repo. Pekerjaan berhenti di persiapan baca dokumen dan lingkungan mesin agen:

- `BRIEF-WOWO.md` dan `ARSITEKTUR-CLOUDFLARE.md` sudah dibaca. Dokumen arsitektur (bukan brief) adalah acuan spike: vinext dulu, dua Worker (`afiliasiku-web` + `afiliasiku-publisher`), antrean hibrida Postgres + Workflows.
- Skill Cloudflare (vinext / Workers / Wrangler) dan skill Supabase (termasuk RLS) sudah dibaca secukupnya untuk mulai S1.
- Di mesin agen (bukan di repo): Docker terpasang dan `dockerd` sempat jalan. `supabase start` **belum** dijalankan. Tidak ada akun eksternal yang dibuat dan tidak ada deploy.

Repo saat hold hanya berisi `README.md` awal (`# afiliasiku`) plus catatan ini.

## Yang sudah diukur

Tidak ada angka. Belum ada:

- `vinext check`, build vinext, atau fallback `@opennextjs/cloudflare`
- ukuran skrip Worker (mentah / terkompresi) dibanding batas 64 MiB uncompressed
- `startup_time_ms`, CPU, atau memori
- latensi supabase-js
- uji cron, unggah YouTube, signed URL, atau Auth/TOTP

Catatan dari dokumen (bukan hasil ukur): halaman Workers limits yang dikutip arsitektur memakai batas **64 MiB uncompressed**; halaman OpenNext/Workflows yang lebih lama masih menulis 3 MiB / 10 MiB compressed. Itu belum diverifikasi dengan `wrangler deploy --dry-run`.

## Yang independen dari adapter dan bisa dipakai ulang

**Belum diimplementasi.** Daftar ini hanya menandai bagian desain yang tidak tergantung vinext, OpenNext, atau SSR Next.js di Workers, supaya desain gratis berikutnya tidak membuangnya:

| Bagian | Kenapa tetap relevan |
|---|---|
| Enkripsi token AES-256-GCM (Web Crypto, IV 12 byte, tag 128 bit, `token_key_id`, rotasi V1→V2) | Hanya butuh `crypto.subtle` dan secret Worker/env. Tidak butuh Next.js. |
| State machine idempotensi `publish_state` (fase `claimed` → `container_created` → `upload_session` → `upload_done` → `publish_requested` → `published`, plus `needs_verification`) | Aturan “tulis penanda sebelum panggilan yang tidak idempoten; jangan memanggil ulang secara buta”. Berlaku untuk cron + lease maupun Workflows. |
| Klaim atomik `claim_schedule(id, revision)` dengan lease, dan batal/jadwal ulang lewat kenaikan `revision` | Logika SQL/PostgREST. Eksekutor (Workflow vs cron) bisa diganti. |
| Aturan anti-spam “per hari” dihitung pada hari **WIB (`Asia/Jakarta`)**, sementara cron Cloudflare berjalan di UTC | Aturan kalender, bukan adapter. |
| Migrasi Postgres dengan **RLS di semua tabel**, AAL2 untuk rute admin, `service_role` hanya di publisher / server | Supabase tetap dipakai untuk Postgres, Auth, dan Storage menurut brief. Paket Free vs Pro mengubah batas file dan jeda, bukan bentuk RLS. |
| Unggah YouTube resumable per chunk 8 MiB (Range + `FixedLengthStream`, satu chunk satu langkah, session URI disimpan sebelum chunk pertama) | Pola streaming supaya tidak mem-buffer file di memori 128 MB. Tetap berguna kalau publisher tetap Worker, termasuk paket Free (hati-hati batas CPU 10 ms dan 50 subrequest). |
| Parsing CSV/XLSX laporan Shopee di browser, bukan di Worker | Menghindari filesystem, `sharp`, dan SheetJS di global scope. |

Yang **terikat** ke desain berbayar dan harus ditinjau ulang: SSR Next.js di Worker (CPU Free 10 ms), Cloudflare Workflows sebagai eksekutor (langkah berulang + CPU per langkah), cron tiap menit sebagai pemicu produksi, dan asumsi Workers Paid / Supabase Pro (unggahan video, signed URL besar, proyek tidak dijeda).

## Berikutnya

Menunggu instruksi revisi setelah arsitektur paket gratis diputuskan. Jangan menganggap S1–S8 lulus atau gagal; semuanya **belum diuji**.
