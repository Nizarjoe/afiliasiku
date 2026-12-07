# AfiliasiKu — demo statis

Demo klik-klik untuk satu pemilik. Produk, jadwal, tautan, dan angka komisi semuanya data contoh.
Tidak ada backend, tidak ada login, tidak ada panggilan ke Shopee.
State tinggal di memori dan `localStorage` peramban (kunci `afiliasiku.demo.v1`).
Tombol **Reset data contoh** mengembalikan data semula.

## Perintah

Dari folder `demo/`:

```bash
npm ci
npm test
npm run audit:slop
npm run build
```

`npm run build` menjalankan `tsc --noEmit`, lalu `vite build`.

## Hasil build

| | |
|---|---|
| Perintah | `npm run build` |
| Folder output | `demo/dist` (dari root repo; `dist/` dari dalam `demo/`) |
| Isi | `index.html`, aset di `assets/`, berkas dari `public/` |
| Base path | `/` |

## SPA fallback

Server statis harus mengembalikan `index.html` hanya bila jalur tidak cocok dengan berkas yang ada.
Berkas sungguhan (`/assets/...`, `/contoh-komisi.csv`, `/contoh-komisi-cacat.csv`, `/favicon.svg`) tetap dilayani sebagai berkas.

nginx:

```nginx
location / {
  try_files $uri $uri/ /index.html;
}
```

Di hosting statis lain, buat rewrite (bukan redirect) dari jalur yang tidak ketemu ke `/index.html`.

## Base path

`base` di `vite.config.ts` adalah `'/'`.
Router membaca `import.meta.env.BASE_URL`, jadi jalur halaman mengikuti base saat build.

Jika demo dipasang di subjalur, misalnya `/afiliasi-demo/`:

1. Ubah `base` menjadi `'/afiliasi-demo/'`.
2. Bangun ulang.
3. Fallback `index.html` berlaku di dalam subjalur itu.

Jangan mengubah base tanpa membangun ulang. Jalur aset tertulis di `index.html` pada saat build.

## Cek lokal

```bash
npm run preview -- --host 0.0.0.0 --port 4173
```

Buka `http://127.0.0.1:4173/`.
Setiap layar memuat label `DEMO – data contoh`.
