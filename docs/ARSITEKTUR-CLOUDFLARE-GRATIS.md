# AfiliasiKu: arsitektur 100% Cloudflare, Rp0/bulan (v2: kartu disimpan, tagihan USD 0)

Disusun 28 November 2026 (WIB). Dokumen ini menggantikan `ARSITEKTUR-GRATIS.md` (Supabase + VPS) dan versi pertama dokumen ini yang tidak memakai kartu. Versi pertama disimpan di `research/ARSITEKTUR-CLOUDFLARE-GRATIS.v1-tanpa-kartu.md`. Desain berbayar (`ARSITEKTUR-CLOUDFLARE.md`) tetap jadi acuan jalur upgrade.

Keputusan pemilik:

- 28 Nov 03:42 WIB: **"saya mau semua dalam cloudflare dan gratis"**.
- 28 Nov 03:53 WIB: **kartu/PayPal boleh disimpan di akun Cloudflare, tapi tagihan harus tetap USD 0.**

Aturan dokumen:

- Semua tautan resmi **dicek 28 Nov 2026 (WIB)**. Tanggal "diperbarui" diambil dari metadata `dateModified` halaman itu.
- Angka jam dan pemakaian adalah **estimasi**.
- Kalau dokumen tidak menyebut sesuatu, ditulis **"dokumen tidak menyebut"**. Kalau dokumen saling bertentangan, ditulis **"dokumen bertentangan"**.
- Tidak ada yang dibuat atau di-deploy.

Syarat: hanya Cloudflare. Tanpa Supabase, tanpa VPS, **tanpa Workers Paid, Images, Stream**, atau add-on berbayar lain.

---

## 0. Ringkasan keputusan

| Lapisan | Desain utama |
|---|---|
| UI admin + link-in-bio | **SPA Vite + React 19 + TS strict + Tailwind + TanStack Query** sebagai **Workers Static Assets** (request aset gratis & tanpa batas). Tanpa SSR. |
| API | **Satu Worker** (Hono + Zod) di `afiliasiku.<subdomain>.workers.dev` |
| Auth | **Cloudflare Access (Zero Trust Free)** di depan `/admin*` dan `/api/admin*`. Login dengan **Google** (MFA lewat verifikasi 2 langkah Google) atau **One-time PIN** email sebagai cadangan. Worker **memverifikasi JWT `Cf-Access-Jwt-Assertion`** (JWKS tim, cek `iss`, `aud`, `exp`, `nbf`, email pemilik) di setiap request admin. **Passkey dan password dihapus.** **TOTP hanya untuk konfirmasi ulang aksi sensitif.** |
| Database | **D1 + Drizzle** sebagai sumber kebenaran. Klaim jadwal pakai `UPDATE … WHERE … RETURNING` bersyarat. Tanpa Durable Object. |
| Penerbit | **Cron Trigger tiap menit** + **Workflows** (satu instance per jadwal×platform, ID `sch-<id>-r<rev>-<platform>`, `sleepUntil`, satu panggilan API per step) |
| Media | **R2 Free** (bucket privat). Browser mengunggah langsung lewat **presigned PUT**. Meta/Telegram menarik media lewat **presigned GET** (S3 endpoint `*.r2.cloudflarestorage.com`, berlaku 1 jam). YouTube/Telegram multipart dibaca Worker lewat binding R2 dengan `range`. **Tanpa `r2.dev`. Tanpa custom domain.** |
| Link-in-bio | Data bio dari **snapshot di KV** (1 baca per kunjungan). Beacon klik ke **Workers Analytics Engine**. Keduanya hanya bisa **gagal saat kuota habis, tidak bisa ditagih**, sehingga traffic publik tidak pernah menyentuh R2 yang bisa ditagih. |
| Backup | **D1 Time Travel 7 hari** + **export harian ke R2** (contoh resmi Workflow `backup-d1`, simpan 14) + unduhan bulanan oleh pemilik |
| Pagar biaya | Batas di aplikasi (storage R2 ≤ 8 GB, operasi Class A/B per bulan ≤ 70%), lifecycle rule hapus media, **budget alert USD 0,01** dan usage notification (kalau tersedia untuk akun ini), tetap di Workers Free (kuotanya tidak bisa ditagih), developer tidak diberi peran billing. Lihat bagian 8. |

**Kelayakan:** bisa, dengan satu gerbang spike yang wajib lulus di akun asli: streaming chunk 8 MiB dari R2 ke YouTube / multipart Telegram harus tetap di bawah 10 ms CPU per step. Auth tidak lagi jadi gerbang CPU, karena verifikasi JWT RS256 butuh < 1 ms (estimasi).

---

## 1. Batas resmi (semua dicek 28 Nov 2026 WIB)

### 1.1 Workers Free

| Batas | Workers Free | Dampak |
|---|---|---|
| Request | **100.000/hari** per **akun**, reset 00:00 UTC (**07:00 WIB**), lewat batas = error 1027 | Akun Cloudflare khusus AfiliasiKu |
| CPU | **10 ms** per request HTTP dan per Cron Trigger. I/O tidak dihitung. Lewat terus = 1102 | Handler tipis, parsing di browser |
| Subrequest | **50 eksternal + 1.000 ke layanan Cloudflare** per invokasi | Video dipecah per step |
| Cron Trigger | **5 per akun**, durasi 15 menit | Pakai 2 |
| Body request masuk | 100 MB (zona Free; workers.dev diperlakukan sebagai situs Free) | Upload tidak lewat Worker (presigned PUT ke R2) |
| Static Assets | gratis dan tanpa batas request, 20.000 file/versi, 25 MiB/file | SPA gratis. Jangan pakai `run_worker_first`. |

Di Workers Free, kuota habis berarti **error**, bukan tagihan.

### 1.2 D1 Free

500 MB per DB, 5 GB per akun, **5 juta rows read/hari**, **100.000 rows written/hari**, 50 query per invokasi (`batch` dihitung satu), row maks 2 MB, **Time Travel 7 hari**. Kalau kuota habis, query ditolak sampai 07:00 WIB.

### 1.3 R2 Free tier

| | Gratis per bulan | Di atasnya (akan ditagih) |
|---|---|---|
| Storage (Standard) | **10 GB-bulan** | USD 0,015/GB-bulan |
| Class A (PUT, POST, LIST, multipart) | **1 juta** | USD 4,50/juta |
| Class B (GET, HEAD) | **10 juta** | USD 0,36/juta |
| Egress | **Gratis** | Gratis |
| Infrequent Access | **Tidak termasuk free tier** | Jangan dipakai |

Pembulatan ke juta berikutnya. Satu operasi di atas kuota sudah ditagih.

### 1.4 Presigned URL

Presigned URL mengizinkan satu operasi pada satu objek, berlaku 1 detik sampai 7 hari. Ditandatangani di server tanpa menghubungi R2 (SigV4). Binding R2 **tidak bisa** membuat presigned URL. Di Worker pakai `aws4fetch` dan token R2 (Object Read & Write, satu bucket). URL berbentuk `https://<ACCOUNT_ID>.r2.cloudflarestorage.com/<bucket>/<key>`. Bucket tetap privat. `r2.dev` tidak dipakai.

### 1.5 Cloudflare Access / Zero Trust Free

Gratis sampai 50 pengguna. Workers.dev + Access tanpa custom domain didukung. Karena Static Assets, router tidak meneruskan `ctx.access`, jadi verifikasi JWT manual wajib. Header `Cf-Access-Jwt-Assertion`, JWKS `https://<tim>.cloudflareaccess.com/cdn-cgi/access/certs`, cek `iss`, `aud`, `exp`, `nbf`.

### 1.6 Workflows Free

10 ms CPU per step. 3.000 step/hari, maks 1.024 step per instance. 100 instance aktif. Retensi state 3 hari. Subrequest: dokumen menulis "50/request" dan juga "per invocation". **Dokumen tidak menjelaskan** apakah satu step = satu invokasi. Desain mengikuti kemungkinan terburuk. Di Free, kuota habis = error, bukan tagihan.

### 1.7 KV, Analytics Engine, Cron

- KV: 100.000 baca/hari, 1.000 tulis/hari, 1 GB. Hanya untuk snapshot bio.
- Analytics Engine: 100.000 data point/hari.
- Cron: UTC, granularitas 1 menit.

### 1.8 Fitur berbayar yang dilarang

Workers Paid, Cloudflare Images, Stream, R2 Infrequent Access, Argo, Load Balancing, Zero Trust Pay-as-you-go, dan `run_worker_first` yang membuat setiap request aset ikut dihitung sebagai invokasi Worker.

---

## 2. Arsitektur

Satu Worker Hono. Access di depan `/admin*` dan `/api/admin*`. Pengunjung membaca `/api/public/bio` dari KV dan mengirim beacon ke Analytics Engine. Browser mengunggah ke R2 lewat presigned PUT. Meta/Telegram menarik presigned GET. Cron menit mengklaim jadwal dan membuat Workflow `sch-<id>-r<rev>-<platform>`. Cron jam-an mengingatkan token, kuota, dan pada 00:00 WIB menjalankan backup.

| Rute | Akses |
|---|---|
| `/admin`, `/admin/*` | Access (aset SPA) |
| `/api/admin/*` | Access + verifikasi JWT di Worker, termasuk oauth start/callback |
| `/`, `/bio`, `/privacy`, `/data-deletion` | Publik |
| `/api/public/bio`, `/api/public/beacon` | Publik, hanya KV dan Analytics Engine |
| `/api/hooks/telegram` | Header `X-Telegram-Bot-Api-Secret-Token` |

---

## 3. Auth

Login = Access. Kebijakan: email pemilik saja. Google dengan 2 langkah, cadangan OTP email. Worker: `requireAccess()` memverifikasi JWT. Tanpa header = 401. Passkey dan password dihapus. TOTP hanya untuk konfirmasi ulang (hubungkan/putuskan akun, ubah aturan, unduh backup, rotasi kunci, ubah email pemilik). Secret TOTP terenkripsi AES-GCM. Anti-replay menyimpan step terakhir. Konfirmasi 5 menit terikat `jti`. CSRF: cek `Origin` pada metode non-GET. Tes lokal memakai JWKS palsu.

---

## 4. Database dan klaim

Waktu = epoch ms. JSON = `TEXT` + `CHECK(json_valid())`. Tidak ada RLS.

```sql
UPDATE schedules
SET status='claimed', lease_until=:now+900000, revision=revision+1
WHERE id IN (SELECT id FROM schedules
             WHERE status='queued' AND run_at <= :now+600000
               AND (lease_until IS NULL OR lease_until < :now)
             ORDER BY run_at LIMIT 20)
RETURNING id, revision, run_at;
```

Instance Workflow `sch-<id>-r<rev>-<platform>`. ID yang sudah ada dihitung sukses. Setiap step memperbarui `publish_state` dengan `WHERE revision=? AND phase=<sebelumnya>`. `needs_verification` tetap untuk Telegram dan FB `file_url`.

Anti-spam per hari WIB: modul TS + `UNIQUE(social_account_id, wib_day, slot)` + `INSERT … SELECT … WHERE NOT EXISTS` di dalam `db.batch()` (jeda 3 jam, produk 7 hari, `text_hash`, batas tahap 1/2/3). Hari WIB (00:00) berbeda dari reset kuota (07:00 WIB).

---

## 5. Penerbit di bawah 10 ms CPU

| Platform | Alur |
|---|---|
| Instagram | container dengan URL presigned, tidur, status (maks 5), `media_publish` |
| Threads | container, tidur, publish |
| Facebook Page | foto `url`; video `file_url` berakhir `needs_verification` |
| Telegram | ≤ 20 MB URL presigned; 20–50 MB multipart streaming; > 50 MB kit manual |
| YouTube | init sesi, satu step per chunk 8 MiB dari `MEDIA.get` range, resume `bytes */N` |
| Pinterest, X, TikTok, WhatsApp | Manual |

Batas video 200 MB pada desain = 25 chunk × 8 MiB di spike ini (200 MiB). Subrequest eksternal bersih: 25 PUT + 1 init + 1 token = 27, di bawah 50.

---

## 6. Media di R2

1. `POST /api/admin/media` memvalidasi MIME dan ukuran, cek pagar biaya, mencatat `uploading`, mengembalikan presigned PUT 15 menit.
2. Browser PUT langsung ke R2.
3. `complete` membandingkan `head` (ukuran dan sha256).
4. Publish memakai presigned GET atau range read.
5. Dihapus setelah semua platform selesai, kecuali kit manual (`retain_until` maks 7 hari).
6. Thumbnail dibuat di browser. Bukan Cloudflare Images.

---

## 7. Backup dan monitoring

D1 Time Travel 7 hari, ditambah export harian 00:00 WIB: unduh dump (REST dimock di lokal), enkripsi AES-GCM, simpan 14 objek di `backups/`. Restore menulis ke DB dev dan dicocokkan lewat jumlah baris dan checksum.

Monitoring: `job_runs`, `quota_usage`, alert Telegram (mock) untuk gagal, `needs_verification`, token ≤ 7 hari, kuota ≥ 70%, backup gagal. `GET /api/admin/health` melaporkan cron terakhir.

---

## 8. Pagar biaya

Kartu boleh tersimpan. Tagihan harus tetap USD 0.

Yang bisa ditagih hanya R2 di atas kuota gratis, atau fitur berbayar yang sengaja dinyalakan (dilarang). Pagar aplikasi: storage ≤ 8 GB, Class A ≤ 700.000/bulan, Class B ≤ 7.000.000/bulan. Di atas itu upload atau presigned GET ditolak dan platform otomatis turun ke kit manual. Lifecycle, budget alert USD 0,01, dan peran tanpa billing adalah pekerjaan akun (C9), bukan kode lokal ini.

---

## 9. Yang dikorbankan

Dibanding Supabase + VPS: tidak ada VPS, tidak ada auto-pause, storage dan video lebih besar, tetapi CPU 10 ms, tidak ada RLS, kuota D1 harian, log pendek, dan ada kartu tersimpan. Dibanding desain berbayar: tidak ada SSR, CPU 5 menit, atau PITR 30 hari.

---

## 10. Pemicu upgrade

CPU 1102, request, D1, Workflows, R2, atau fitur (SSR, video > 200 MiB, PITR lebih panjang) yang melewati ambang di dokumen ini. Langkahnya Workers Paid atau tagihan R2 kecil. Bukan bagian spike lokal.

---

## 11. Tiga risiko teratas

1. CPU 10 ms pada streaming 8 MiB. Gerbang C9. Fallback: kit manual.
2. Tagihan R2 karena kartu tersimpan. Pagar aplikasi di bagian 8.
3. Kuota harian habis sampai 07:00 WIB, dan semua ada di satu akun.

Risiko lain: aturan path Access salah (Worker tetap menolak tanpa JWT), cookie Access tidak ikut redirect OAuth (C9), platform menolak URL presigned (uji akun nyata).

---

## 12. Yang belum diketahui

1. CPU streaming 8 MiB dari R2 ke `fetch` PUT di Free.
2. Subrequest Workflows Free: per step atau per instance.
3. Apakah budget alert tersedia untuk akun Free + kartu.
4. Perilaku aturan path Access di `*.workers.dev` + Static Assets.
5. Apakah cookie `CF_Authorization` ikut di callback OAuth.
6. Apakah Meta/Google/Telegram menerima presigned URL R2.
7. Ketersediaan Rate Limiting binding di Free. Cadangan di spike ini: penghitung D1.

---

## 13. Bagian yang dipakai ulang

| Bagian | Status di spike ini |
|---|---|
| AES-256-GCM (Web Crypto, IV 12 byte, `key_id`) | Dipakai. Frame per 32 KiB supaya dump tidak dienkripsi sebagai satu buffer plaintext. |
| `publish_state` + `needs_verification` | Dipakai, disimpan di D1 (`publish_phase` + cursor JSON). |
| Lease/revisi + ID instance Workflow | Dipakai. Klaim kedaluwarsa ikut diambil lagi dan menaikkan revisi. |
| Anti-spam WIB | Dipakai: TS + `UNIQUE` + `INSERT … WHERE NOT EXISTS` di `db.batch()`. |
| Adapter platform | Dipakai, satu panggilan eksternal per step. |
| YouTube resumable 8 MiB | Dipakai. Sumber byte = range read. |
| Passkey, sesi DIY, chunk store KV, RLS, Supabase, VPS | Dibuang. Folder `supabase/` tidak ada di branch ini. |

---

## 14. Rencana spike

C1–C8 lokal. C9 butuh akun pemilik dan tidak dimulai di branch ini.

| ID | Lulus jika |
|---|---|
| C1 | CI hijau, `wrangler deploy --dry-run` hijau, `supabase/` tidak ada |
| C2 | Semua `/api/admin/*` tanpa JWT valid = 401; `aud`/`iss`/kedaluwarsa/`kid` ditolak; replay TOTP ditolak |
| C3 | Setiap aturan anti-spam menolak dengan alasan yang jelas; batas tengah malam WIB |
| C4 | Crash di setiap batas fase: tepat satu posting atau `needs_verification`, tidak pernah dobel |
| C5 | Presign PUT/GET, `complete` + head, pagar 8 GB / 70% |
| C6 | Resume YouTube, offset benar, tidak ada buffer satu file |
| C7 | Telegram URL, multipart (Content-Length tepat), dan kit manual |
| C8 | Restore cocok (jumlah baris dan checksum); alert ke mock |
| C9 | Di akun asli. Belum dimulai. |

---

## 15. Yang dibutuhkan dari pemilik

1. Akun Cloudflare khusus, 2FA, kartu tersimpan, R2 aktif, Zero Trust Free.
2. Akun Google dengan verifikasi 2 langkah sebagai `OWNER_EMAIL`.
3. Untuk C9: undang developer tanpa peran Billing, atau API token terbatas. Jangan kirim password.
4. Budget alert USD 0,01 dan usage notification R2, kalau menunya ada.
5. Aplikasi authenticator untuk TOTP konfirmasi ulang.
6. Domain belum perlu.
7. Opsional: monitor uptime di luar Cloudflare.
8. Akun platform, bot Telegram, dan laporan Shopee seperti brief produk.

Brief agen: `docs/SPIKE-BRIEF-CF.md`.
