# ADR 0010: Caption Workers AI

Date: 2026-12-07

## Keputusan

Binding `AI`, model dari `AI_MODEL` (default `@cf/meta/llama-3.1-8b-instruct-fast`). Hash SHA-256 dari teks yang sudah dinormalisasi (NFKC, huruf kecil, spasi digabung). Hash yang sama ditolak pada platform yang sama dan pada platform lain.

Kuota atau galat model tidak menggagalkan alur: caption jatuh ke template yang menyebut nama platform, `needs_review = 1`, alasan `ai_quota` atau `ai_error`. Template dua platform berbeda supaya tidak saling menabrak.

Model yang membutuhkan metode bayar tidak dipilih. Kalau nama model di akun Free salah, panggilan gagal dan template yang dipakai. Itu sengaja.
