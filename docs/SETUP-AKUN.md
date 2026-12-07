# Penyiapan akun pemilik

Jangan kirim kata sandi ke siapapun. Semua nilai di bawah masuk ke secret Worker, bukan ke repo. Tidak ada langkah deploy di dokumen ini.

Akun Cloudflare target: Watsstudioo, `account_id` `e7f907c53e393bffb6ec66ed8e89b045`. Nama sumber daya baru wajib berawalan `afiliasiku-`. Jangan sentuh sumber daya lain di akun, termasuk proyek Pages `afiliasiku` yang sedang hidup di https://afiliasiku.pages.dev.

## Secret dan untuk apa

| Nama | Untuk |
|---|---|
| `OWNER_EMAIL` | Email yang boleh lewat verifikasi Access |
| `POLICY_AUD` | Audience tag aplikasi Access |
| `TEAM_DOMAIN` | Penerbit JWT, `https://<tim>.cloudflareaccess.com` |
| `ACCESS_JWKS_URL` | JWKS tim, biasanya `https://<tim>.cloudflareaccess.com/cdn-cgi/access/certs` |
| `ALLOWED_ORIGIN` | Origin browser yang boleh memanggil API tulis |
| `R2_ACCESS_KEY_ID` | Access key token R2 untuk URL bertanda tangan |
| `R2_SECRET_ACCESS_KEY` | Secret token R2 itu |
| `R2_ACCOUNT_ID` | Akun di endpoint S3 R2 |
| `R2_BUCKET_NAME` | Nama bucket, rencananya `afiliasiku-media` |
| `MEDIA_ENC_KEY_B64` | Kunci AES-256, 32 byte, base64. Untuk token dan cadangan |
| `MEDIA_ENC_KEY_ID` | Label kunci aktif, misalnya `v1` |
| `MEDIA_ENC_KEY_B64_NEXT` | Kunci berikutnya untuk rotasi |
| `MEDIA_ENC_KEY_ID_NEXT` | Label kunci berikutnya |
| `SETUP_TOKEN` | Sekali pakai untuk mendaftarkan TOTP |
| `TELEGRAM_BOT_TOKEN` | Token BotFather |
| `TELEGRAM_WEBHOOK_SECRET` | Nilai header `X-Telegram-Bot-Api-Secret-Token` |
| `TELEGRAM_ALERT_CHAT_ID` | Chat pengingat ke pemilik |
| `TELEGRAM_ALLOW_CHAT_IDS` | Daftar chat yang boleh mengirim tautan produk, dipisah koma |
| `CF_API_TOKEN` | Token baca D1 untuk cadangan. Bukan token deploy di repo |
| `CF_ACCOUNT_ID` | Akun untuk panggilan API cadangan |
| `D1_DATABASE_ID` | ID basis `afiliasiku-db` |
| `SHOPEE_AFFILIATE_ID` | Affiliate id untuk pola `an_redir`. Belum terverifikasi untuk akun ini |
| `META_APP_ID` | Aplikasi Meta (Instagram, Facebook Page, Threads) |
| `META_APP_SECRET` | Rahasia aplikasi Meta |
| `GOOGLE_CLIENT_ID` | Klien OAuth Google untuk YouTube |
| `GOOGLE_CLIENT_SECRET` | Rahasia klien Google |
| `PINTEREST_CLIENT_ID` | Aplikasi Pinterest |
| `PINTEREST_CLIENT_SECRET` | Rahasia aplikasi Pinterest |
| `TIKTOK_CLIENT_KEY` | Client key aplikasi TikTok |
| `TIKTOK_CLIENT_SECRET` | Rahasia aplikasi TikTok |
| `PINTEREST_ENABLED` | `false` sampai Standard access disetujui, lalu `true` |
| `AI_MODEL` | Model Workers AI tanpa metode bayar. Default di konfigurasi tes: `@cf/meta/llama-3.1-8b-instruct-fast` |

Binding yang bukan secret: D1 `DB`, R2 `MEDIA`, KV `BIO`, Analytics `ANALYTICS`, Workflow `PUBLISH_WORKFLOW`, `BACKUP_WORKFLOW`, `FEED_WORKFLOW`, dan `AI`.

## Cloudflare

1. Aktifkan 2FA akun. Kartu boleh tersimpan; tagihan harus tetap USD 0. Pasang budget alert USD 0,01 bila menu itu ada.
2. Buat D1 `afiliasiku-db` dan `afiliasiku-dev`. Jangan jalankan migrasi remote dari PR ini. Migrasi lokal: `pnpm exec wrangler d1 migrations apply afiliasiku-db --local`.
3. Buat bucket R2 privat `afiliasiku-media`. CORS hanya untuk origin Worker sendiri. Lifecycle: prefix `media/` 14 hari, `backups/` 30 hari. Jangan Infrequent Access.
4. Buat token R2 Object Read & Write untuk bucket itu saja. Itu `R2_ACCESS_KEY_ID` dan `R2_SECRET_ACCESS_KEY`.
5. Buat namespace KV `afiliasiku-bio` untuk snapshot bio.
6. Zero Trust Free. Aplikasi Access melindungi `/admin` dan `/api/admin`. Kebijakan: email pemilik saja. Google dengan verifikasi 2 langkah, OTP email sebagai cadangan.
7. Workers AI tersedia di Free. Jangan memilih model yang meminta metode bayar.
8. Jangan upgrade Workers Paid, Images, atau Stream.

## Telegram (BotFather)

1. `/newbot`, simpan token sebagai `TELEGRAM_BOT_TOKEN`.
2. Pilih string acak panjang untuk `TELEGRAM_WEBHOOK_SECRET`.
3. Jadikan bot admin channel tujuan posting.
4. Catat chat id pemilik dan channel yang boleh mengirim tautan. Isi `TELEGRAM_ALERT_CHAT_ID` dan `TELEGRAM_ALLOW_CHAT_IDS`.
5. Setelah ada host: `setWebhook` ke `https://<host>/api/hooks/telegram` dengan `secret_token` yang sama. Kirim tautan panjang `https://shopee.co.id/...`, bukan tautan pendek.

## Meta (Instagram, Facebook Page, Threads)

1. Buat aplikasi di Meta for Developers. Pemilik punya peran di aplikasi.
2. Instagram: akun Professional. Izin publikasi konten. Untuk akun sendiri, Standard Access sering cukup tanpa App Review. Baca `content_publishing_limit` sebelum tayang.
3. Facebook Page: `pages_manage_posts`, token Page. Mode pengembangan, pemilik adalah pengurus Page. Perilaku `file_url` belum terverifikasi di akun nyata.
4. Threads: akun pemilik sebagai Threads Tester. Use case Threads. Teks maksimal 500 karakter.
5. Redirect yang dipakai spike lama masih di bawah Access (`/api/admin/oauth/callback`). Daftarkan host yang sama dengan aplikasi.
6. Halaman privasi dan penghapusan data: pakai URL di host yang sama setelah migrasi ADR 0006. Jangan mengubah Pages yang sedang hidup.

## Google (YouTube)

1. Google Cloud, proyek khusus AfiliasiKu. Aktifkan YouTube Data API.
2. OAuth klien web. Redirect di host aplikasi.
3. Mode Testing membuat token kedaluwarsa sekitar 7 hari: sambungkan ulang saat pengingat muncul. Video publik lewat `videos.insert` masih perlu keputusan pemilik soal status verifikasi aplikasi.
4. Login OAuth dilakukan pemilik. Jangan memberikan kata sandi Google.

## TikTok

1. Aplikasi di TikTok for Developers. Produk Content Posting API.
2. Redirect URI persis `https://<host>/auth/tiktok/callback`.
3. Scope `video.upload`. Mode inbox: `POST /v2/post/publish/inbox/video/init/` dengan `source: FILE_UPLOAD`.
4. Direct Post publik tidak dipakai. Audit TikTok menolak alat untuk akun sendiri.
5. Pemilik menyelesaikan draf di aplikasi TikTok. Jangan menaruh tautan atau teks promo di dalam berkas video.
6. Maksimal sekitar 5 draf tertunda per 24 jam (batas dokumen TikTok; cek ulang saat pengajuan).

## Pinterest

1. Akun bisnis. Buat aplikasi.
2. Redirect `https://<host>/auth/pinterest/callback`.
3. Biarkan `PINTEREST_ENABLED=false` sampai Standard access disetujui. Selama itu antrian memakai kit manual.
4. Standard access meminta demo alur OAuth. Untuk pemakai tunggal, rekaman terminal sering diterima. Apakah `workers.dev` diterima sebagai domain: belum terverifikasi.
5. Kebijakan privasi harus bisa dibuka publik di host yang sama.

## Shopee

1. Daftar Shopee Affiliate. Siapkan identitas sesuai syarat mereka.
2. Salin affiliate id ke `SHOPEE_AFFILIATE_ID`.
3. Unduh Product Feed (CSV) dari dashboard. Unggah di panel. Jangan mengirim tautan halaman untuk di-scrape.
4. Uji satu tautan `an_redir`, lalu cek Click Report. Kalau komisi tidak tercatat, pakai Custom Link manual.
5. Open API: kalau menu API Saya belum memberi App ID, fitur itu tetap mati. Jangan meminta scraping sebagai pengganti.
6. Ekspor laporan klik dan konversi bila sudah ada data. Format kolom belum terverifikasi.

## X dan WhatsApp Channel

Tidak ada API. Panel menyalin caption dan tautan. Posting dilakukan pemilik.

## Yang tidak dilakukan dari repo ini

Tidak ada `wrangler deploy`, tidak ada migrasi `--remote`, tidak ada perubahan proyek Pages yang sedang hidup.
