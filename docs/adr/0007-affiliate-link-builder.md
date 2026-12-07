# ADR 0007: Pembuat tautan afiliasi yang bisa diganti

Date: 2026-12-07

## Keputusan

Pola `https://s.shopee.co.id/an_redir?origin_link=&affiliate_id=&sub_id=` diimplementasikan sebagai `AffiliateLinkBuilder` di `src/affiliate/link-builder.ts`. `affiliate_id` hanya dari env `SHOPEE_AFFILIATE_ID`. Lima slot `sub_id` alfanumerik, digabung dengan tanda hubung.

## Status pola

Belum terverifikasi untuk akun pemilik. Modul ini tidak memanggil Shopee. Uji satu tautan di Click Report sebelum dipakai massal. Pengganti: tempel Custom Link manual, atau adapter lain yang memenuhi interface yang sama.

Open API Shopee adalah `ShopeeOpenApiUnavailable`. Metode itu menolak dengan `not_implemented`. Tidak ada pengambil halaman produk.
