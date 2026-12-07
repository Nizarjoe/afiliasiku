# ADR 0009: Batch mingguan dan pagar fase 1

Date: 2026-12-07

## Keputusan

`planWeek` menyusun draf Senin–Minggu, zona Asia/Jakarta. Baris tetap `draft` sampai `POST /api/admin/batches/:id/approve`. Hanya item yang lolos `createSchedule` mendapat baris `schedules` berstatus `queued`. Persetujuan kedua tidak membuat jadwal kedua.

Fase 1 dipaksa di `claimDue`, sebelum `UPDATE … RETURNING`:

- maksimal 1 posting per platform per hari WIB
- jeda minimal 3 jam pada platform yang sama
- produk yang sama tidak diulang 7 hari pada platform yang sama

Pelanggar di antara jadwal yang sudah jatuh tempo ditandai `rejected` supaya cron tidak mengambilnya lagi. Tahap 2 dan 3 di API jadwal lama tetap ada, tetapi klaim fase 1 menolak kelebihan harian.
