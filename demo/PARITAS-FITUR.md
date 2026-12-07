# Paritas fitur: mockup lama vs demo pegboard

Diperbarui 2 Desember 2026 (WIB) setelah revisi cabang `demo/pegboard`.
Acuan fitur: mockup 7 layar dan BRIEF-WOWO.md. Gaya yang dipakai demo tetap papan pasak neo-brutalism.

Semua baris di bawah berstatus **Sama**: fungsi, label, dan alur mockup ada di demo. Angka KPI posting mengikuti jadwal contoh yang hidup (bukan angka tetap 41/49). Tombol "Muat ulang" yang menyerupai sinkron Shopee dihapus.

## Ringkasan

| Status | Jumlah |
|---|---|
| Sama | 106 |
| Berbeda | 0 |
| Hilang | 0 |
| Tambahan yang menggeser alur | 0 |

## Tabel

| # | Layar/Fitur | Status | Bukti |
|---|---|---|---|
| 1 | Menu 01–07 mockup + Privasi di akhir | Sama | `Shell.tsx` `LINKS`; `v2_ringkasan_desktop_1440.png` |
| 2 | Label menu panjang | Sama | Ringkasan, Produk & Link, Editor Konten, Kalender & Antrian, Impor Laporan, Link-in-bio publik, Akun Platform |
| 3 | Halaman awal ringkasan | Sama | rute `/` `RingkasanPage` |
| 4 | Nav kiri, di mobile jadi tumpukan | Sama | `.app-shell` / `.side`; `v2_ringkasan_mobile_390.png` |
| 5 | Lewati ke konten | Sama | `Shell.tsx` tautan skip |
| 6 | Penanda data contoh | Sama | `DEMO_LABEL` di shell dan bio |
| 7 | Reset data contoh | Sama | tombol di sidebar, tetap ada |
| 8 | Halaman rusak / 404 | Sama | rute `*` di `Shell.tsx` |
| 9 | localStorage | Sama | `STORAGE_KEY` `afiliasiku.demo.v1` versi 2 |
| 10 | Nama ringkasan minggu ini | Sama | judul `RingkasanPage` |
| 11 | Filter 7/30 hari | Sama | select `#periode`; `ringkasan.test.ts` |
| 12 | + Konten baru | Sama | tautan ke `/editor` |
| 13 | KPI Klik | Sama | 1.284; `ringkasan.test.ts` |
| 14 | KPI Pesanan selesai + tertunda | Sama | 37; dibatalkan tidak dijumlah |
| 15 | KPI Est. komisi + catatan PPh | Sama | Rp 412.000, teks sebelum PPh |
| 16 | KPI Posting terbit n/m + sisa manual | Sama | kartu Posting terbit di `RingkasanPage` |
| 17 | Grafik klik 9 platform | Sama | `summary.bars`; cuplikan ringkasan |
| 18 | Kartu Perlu tindakan | Sama | manual hari ini, umur impor, kalimat aturan |
| 19 | Buka antrian hari ini | Sama | tautan `/antrian` |
| 20 | Tabel kinerja per produk | Sama | kolom produk, platform terbaik, klik, pesanan, komisi |
| 21 | Grafik klik tidak tergantikan komisi | Sama | grafik di ringkasan adalah klik; pesanan ada di tabel bawah |
| 22 | Tabel pesanan | Sama | "Pesanan terbaru", tidak mengganti tabel produk |
| 23 | Riwayat berkas impor | Sama | "Berkas impor" + Hapus impor |
| 24 | Tanpa tombol Muat ulang | Sama | tidak ada di `RingkasanPage` (dihapus karena menyerupai sinkron) |
| 25 | Periode lewat filter 7/30 | Sama | `#periode`, bukan hanya min–maks |
| 26 | Nama Produk & Link | Sama | `ProdukPage` |
| 27 | Field URL Shopee | Sama | `#purl` |
| 28 | Nama produk | Sama | `#pname` |
| 29 | Harga format Rp | Sama | `parseRupiahInput`; `money.test.ts` |
| 30 | Foto manual | Sama | `#pfoto` |
| 31 | Peringatan S&K 7.4 h | Sama | banner di form produk |
| 32 | Kategori opsional | Sama | label "Kategori (opsional)" |
| 33 | Simpan produk | Sama | tombol Simpan produk |
| 34 | Tabel 9 sub_id | Sama | `SubTable` di `Produk.tsx` |
| 35 | Tempel link hasil Custom Link | Sama | input per platform, `save-custom-links` |
| 36 | Salin semua Sub_id | Sama | `subIdBlock`; `linksBoard.test.ts` |
| 37 | Simpan link sekaligus | Sama | tombol Simpan link |
| 38 | URL contoh tetap tersedia di generator | Sama | `exampleUrl` tersimpan bersama link tempel |
| 39 | Status x/9 | Sama | `fillLabel`; `linksBoard.test.ts`; lencana 5/9 dan 9/9 |
| 40 | Terakhir diposting | Sama | `lastPostedPhrase` |
| 41 | Buat konten | Sama | tautan `/editor?produk=` |
| 42 | Lengkapi link | Sama | tombol pada baris yang belum 9/9 |
| 43 | Hapus produk | Sama | tetap ada, tidak mengganti Buat konten / Lengkapi link |
| 44 | Pola sub_id | Sama | `buildSubId`; `subId.test.ts` |
| 45 | Tanggal acuan minggu | Sama | `#tanggal-sub` |
| 46 | Nama editor multi-platform | Sama | `EditorPage` |
| 47 | Cek teks ganda | Sama | tombol; `findIdenticalPairs`; `caption.test.ts` |
| 48 | Jadwalkan dari editor | Sama | tombol membawa produk, platform, caption, jam ke `/antrian` |
| 49 | Pesan utama | Sama | `#base` |
| 50 | Media + Unggah | Sama | tag berkas dan "+ Unggah" |
| 51 | Tab 9 platform | Sama | `role="tab"` di `Editor.tsx` |
| 52 | Penghitung karakter | Sama | `{n} / {batas}` |
| 53 | Tag Sub_id | Sama | di panel varian |
| 54 | Field jadwal | Sama | `#when` |
| 55 | Petunjuk IG dan TikTok | Sama | banner link-in-bio nomor produk |
| 56 | Pengungkapan affiliate | Sama | `DISCLOSURE` / `applyDisclosure` |
| 57 | Pratinjau caption | Sama | blok Pratinjau di editor |
| 58 | Varian terlihat lewat tab | Sama | sembilan tab, caption tersimpan dimuat saat tab dipilih |
| 59 | Simpan caption + validasi | Sama | tolak pendek, over limit, identik bila aturan aktif |
| 60 | Kalender dan antrian satu layar | Sama | `/antrian` `AntrianPage`; `/manual` mengarah ke sana |
| 61 | Legenda mode | Sama | tag Otomatis, Manual berbantu, Bersyarat |
| 62 | Inisial platform di sel | Sama | `PLATFORM_INITIAL` `.cal-mark` |
| 63 | Navigasi bulan | Sama | Bulan sebelumnya, Hari ini, Bulan berikutnya |
| 64 | Antrian dengan caption dan aksi | Sama | `QueueCard` |
| 65 | Terbit otomatis vs Terjadwal | Sama | `queueLabel` di `ringkasan.ts` |
| 66 | Form jadwal di kalender | Sama | form "Jadwalkan posting" tetap, editor tidak perlu mengetik ulang |
| 67 | Tolak jeda 3 jam dan ulang 7 hari | Sama | `findViolations`; `antispam.test.ts` |
| 68 | Batas tahap 1/2/3 | Sama | `maxPerDay`; tes "tahap 1"; form Akun |
| 69 | Kit manual di antrian yang sama | Sama | tombol di `QueueCard`, bukan halaman terpisah |
| 70 | Satu tombol salin caption + link | Sama | "Salin caption + link" |
| 71 | Unduh media | Sama | tombol Unduh media |
| 72 | Buka aplikasi | Sama | "Buka {platform}" + pesan contoh, tanpa meninggalkan demo |
| 73 | Tandai sudah diposting + URL | Sama | tombol membuka field URL lalu Simpan |
| 74 | Tautan posting yang sudah ditandai | Sama | `postedUrl` di kartu |
| 75 | Pengingat manual disebut di antrian | Sama | kalimat pengingat di bawah judul antrian |
| 76 | Nama Impor laporan Shopee | Sama | `ImporPage` |
| 77 | Jenis konversi / klik | Sama | `#rtype` |
| 78 | CSV, XLSX, tarik-lepas | Sama | `.drop`; `xlsxRead.test.ts` |
| 79 | Pakai file contoh satu klik | Sama | tombol mengisi pemetaan dan pratinjau |
| 80 | Pemetaan kolom + template | Sama | `guessMapping` / `applyMapping`; `importMap.test.ts` |
| 81 | Pratinjau baris ditolak | Sama | daftar Siap masuk / Ditolak; `v2_impor_error_desktop_1440.png` |
| 82 | Dedup order_id | Sama | `importMap.test.ts` |
| 83 | Impor klik, dedup sub_id+tanggal | Sama | jenis Laporan klik; tes dedup klik |
| 84 | Banner format belum terverifikasi | Sama | banner di atas form impor |
| 85 | Unduh berkas contoh | Sama | tetap ada, plus Pakai file contoh |
| 86 | Judul kolom gaya Shopee | Sama | `CONVERSION_SAMPLE`; tes komisi 6.200 |
| 87 | Layar Akun Platform | Sama | `/akun` `AkunPage` |
| 88 | Terhubung / Putuskan / Atur | Sama | `set-account` |
| 89 | Keterangan mode akun | Sama | `accountNote` |
| 90 | Aturan bisa diubah | Sama | tahap, jam, hari, checkbox identik |
| 91 | Pengaturan pengingat | Sama | `#tg` |
| 92 | Nama Link-in-bio | Sama | menu dan halaman; bukan "Nomor bio" |
| 93 | Halaman publik tanpa menu admin | Sama | `App.tsx` `Frame` merender `BioPage` di `/bio` |
| 94 | Identitas publik | Sama | avatar AK, @akun.contoh, deskripsi |
| 95 | Pengungkapan komisi di bio | Sama | paragraf affiliate di `Bio.tsx` |
| 96 | Cari langsung, label jelas | Sama | `#q` "Cari nomor atau nama produk" |
| 97 | "02" cocok ke nomor 2 | Sama | `matchesBioQuery`; `bioSearch.test.ts` |
| 98 | CTA Lihat di Shopee | Sama | teks kartu `No.xx` |
| 99 | Tautan langsung | Sama | `href` ke custom link atau URL Shopee, `target=_blank` |
| 100 | Cari nomor dan nama, seperti mockup | Sama | `matchesBioQuery` tidak memakai kategori |
| 101 | Kebijakan privasi | Sama | `/privasi` |
| 102 | Form hapus data contoh | Sama | `PrivasiPage` |
| 103 | Sembilan platform, tiga mode | Sama | `PLATFORMS` |
| 104 | Batas karakter selain Telegram | Sama | `platforms.ts` |
| 105 | Telegram 4096 | Sama | `platforms.test.ts` |
| 106 | Label Manual berbantu dan Bersyarat | Sama | `modeLabel`; `platforms.test.ts` |
