# STRIDE (local spike)

Scope: login, upload, admin API, OAuth start/callback. This is a design check for the local Worker, not a pentest. Real Access, real R2 CORS, and the OAuth cookie are C9.

| Area | Threat | What the spike does |
|---|---|---|
| Login / spoofing | A request pretends to be the owner. | Every `/api/admin/*` route returns 401 without a valid Access JWT. `iss`, `aud`, `exp`, `nbf`, `kid`, and email are checked. |
| Login / tampering | A captured JWT is reused against a different app. | `aud` must be `POLICY_AUD`. A wrong audience is 401. |
| Login / repudiation | A sensitive change has no second factor. | Disconnect, rules, backup download, key rotation, and owner email require a TOTP confirm bound to the JWT `jti`. Replayed TOTP steps are rejected. |
| Login / disclosure | Tokens or captions land in logs. | Structured logs drop caption, token, authorization, email, and secret fields. Backup download logs only the byte length. |
| Login / denial of service | JWKS or TOTP work is unbounded. | JWKS is cached per isolate. TOTP is HMAC-SHA1. Public beacon is capped at 30 hits per minute per IP in D1. |
| Login / elevation | A confirmed session changes who counts as the owner. | Owner-email change requires step-up. The new email replaces the allowlist the Worker checks. |
| Upload / spoofing | A client uploads a different object than it declared. | PUT signs content type, length, and sha256. `complete` rejects a head that disagrees. |
| Upload / tampering | A presigned URL is edited. | Tests re-sign with `aws4fetch` and reject a changed content-length. |
| Upload / disclosure | The bucket is public. | Objects are private. GET URLs expire in 1 hour and are not minted past the 70% Class A/B block. |
| Upload / denial of service | Uploads fill the 10 GB free tier and create a bill. | Uploads stop above 8 GB stored. The Worker does not buffer the file. |
| Admin / spoofing | A cross-site page calls the API with the owner's browser. | Non-GET admin routes require `Origin` equal to `ALLOWED_ORIGIN`. |
| Admin / disclosure | Backup SQL is downloaded by a stolen Access session. | Download requires TOTP and only keys under `backups/`. The object is AES-256-GCM. |
| OAuth / spoofing | Start/callback mint a platform token without Access. | Both routes are under `/api/admin` and require the JWT. This spike does not call Google or Meta. |
| OAuth / tampering | `state` is missing. | The callback rejects a query that fails Zod (`code` plus UUID `state`). |
| OAuth / elevation | The callback is a top-level navigation that skips the Worker. | `run_worker_first` is off. The SPA callback page must POST to the API. C9 has to show the Access cookie is still sent. |

Out of scope here: a real Access policy misroute (the Worker still returns 401), platform rejection of presigned URLs, and billing alerts in the Cloudflare dashboard.

## v2

| Area | Threat | Mitigation |
|---|---|---|
| Telegram webhook / spoofing | Seseorang mengirim `update_id` dan menyisipkan produk. | Header `X-Telegram-Bot-Api-Secret-Token` dibanding waktu-tetap. Chat di luar `TELEGRAM_ALLOW_CHAT_IDS` diabaikan. `update_id` unik sehingga pengiriman ulang tidak menulis dua kali. |
| Telegram / disclosure | Caption atau tautan masuk log. | Log hanya `updateId` dan kode hasil. Balasan bot hanya ke chat yang lolos allowlist. |
| Telegram / tampering | Tautan pendek dipaksa di-resolve supaya Worker mengunduh halaman Shopee. | Tautan pendek ditolak tanpa `fetch`. Host selain pesan Telegram tidak dihubungi. |
| OAuth callback / spoofing | Penyerang menukar `code` curian. | `state` UUID sekali pakai, kedaluwarsa 10 menit, PKCE `S256`. Redirect URI harus origin `ALLOWED_ORIGIN`. Pinterest menolak saat flag mati. |
| OAuth / disclosure | Token platform kembali ke browser atau log. | Token dienkripsi AES-GCM sebelum D1. Log tidak memuat `code`, access token, atau refresh token. Browser hanya menerima redirect ke `/akun`. |
| OAuth / replay | Callback yang sama diulang. | Baris `oauth_states` dihapus saat dipakai. Pemakaian kedua `state_tidak_valid`. |
| CSV / tampering | Berkas meminta Worker mengunduh URL sewenang-wenang. | Zod menolak baris. Gambar hanya `https` ke `susercontent.com` atau `cf.shopee.co.id`. Redirect tidak diikuti. Ukuran di atas 512 KB dibuang. |
| CSV / denial of service | CSV besar menghabiskan 10 ms CPU dalam satu permintaan. | Permintaan hanya menyimpan body ke R2. Urai paling banyak 8 baris atau satu gambar per langkah Workflow. |
| Admin / elevation | Batch atau feed dipanggil tanpa Access. | Jalur `/api/admin/*` tetap `requireAccess` dan cek `Origin`. Uji 401 mencakup rute baru. |
| Admin / repudiation | Antrian terbit tanpa persetujuan. | Item batch tetap `draft` sampai persetujuan. Klaim menolak posting kedua pada hari WIB yang sama. |
| X / biaya | Kode memanggil API X berbayar. | Kit manual hanya merangkai teks. Tidak ada host `api.x.com`. |
