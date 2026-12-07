# ADR 0008: Bot Telegram sebagai pintu produk

Date: 2026-12-07

## Keputusan

`POST /api/hooks/telegram` memverifikasi `X-Telegram-Bot-Api-Secret-Token` dengan perbandingan waktu tetap. Chat yang tidak ada di `TELEGRAM_ALLOW_CHAT_IDS` diabaikan dan tetap menjawab 200 supaya Telegram tidak mengulang tanpa batas. `update_id` disimpan di `webhook_events`; konflik dianggap duplikat.

Tautan panjang `shopee.co.id` disimpan sebagai produk. Tautan pendek tidak di-resolve. Tidak ada permintaan ke host Shopee dari webhook ini.

Caption memakai Workers AI. Kalau kuota atau panggilan gagal, template dipakai dan baris ditandai perlu ditinjau.
