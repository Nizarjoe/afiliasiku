# ADR 0011: Product Feed dan adapter platform

Date: 2026-12-07

## Product Feed

CSV diunggah ke R2 (`content-type: text/csv`, batas 2 MB). Worker tidak mengurai berkas di permintaan HTTP. `FeedWorkflow` memanggil `runFeedStep`: paling banyak 8 baris atau satu gambar per langkah. Zod menolak baris tanpa judul, harga, atau tautan https `shopee.co.id`. Gambar hanya dari `susercontent.com` atau `cf.shopee.co.id`, tanpa mengikuti redirect.

Nama kolom feed belum diverifikasi terhadap berkas sungguhan. Alias yang diterima ada di `src/feed/csv.ts`.

## Platform

- Otomatis: Instagram, Facebook Page, Threads, YouTube, Telegram, TikTok inbox (`FILE_UPLOAD`, satu chunk per langkah, hasil `needs_verification` karena pemilik menyelesaikan posting di aplikasi).
- Pinterest: adapter dan OAuth ada. `PINTEREST_ENABLED=false` membuat publikasi jatuh ke kit manual dan `/api/admin/oauth/pinterest` menjawab 403.
- X dan WhatsApp Channel: teks siap salin. Tidak ada panggilan API X.
- Video TikTok di atas 200 MiB menjadi kit manual, sama seperti batas media spike.

## CPU

Pengurai CSV kecil dan perencana chunk diukur di tes lokal (ambang longgar 15 ms pada jam dinding, bukan meter CPU Workers). Risiko yang belum diukur di akun asli: hash atau salin gambar 512 KB, streaming chunk video, dan respons AI. I/O tidak dihitung sebagai CPU, tetapi menyalin byte di JavaScript dihitung.
