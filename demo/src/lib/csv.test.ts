import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseCommissionCsv } from './csv';

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '../../public');

const header =
  'order_id,sub_id,status,nilai_pesanan,komisi,waktu_pembelian';

describe('parser CSV komisi', () => {
  it('membaca berkas contoh yang bersih', () => {
    const text = readFileSync(join(publicDir, 'contoh-komisi.csv'), 'utf8');
    const parsed = parseCommissionCsv(text);
    expect(parsed.fileError).toBeNull();
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(4);
    expect(parsed.rows[0]).toMatchObject({
      orderId: 'ORD-CONTOH-01',
      subId: 'instagram-setrika-uap-lipat-49',
      status: 'selesai',
      orderValue: 259000,
      commission: 12950,
    });
    expect(parsed.rows[3]?.status).toBe('dibatalkan');
  });

  it('melaporkan error per baris pada berkas cacat', () => {
    const text = readFileSync(join(publicDir, 'contoh-komisi-cacat.csv'), 'utf8');
    const parsed = parseCommissionCsv(text);
    expect(parsed.fileError).toBeNull();
    expect(parsed.rows.map((row) => row.orderId)).toEqual(['ORD-CACAT-OK']);
    expect(parsed.errors.map((error) => error.line)).toEqual([3, 4, 5]);
    expect(parsed.errors[0]?.message).toMatch(/order_id kosong/);
    expect(parsed.errors[1]?.message).toMatch(/sub_id/);
    expect(parsed.errors[1]?.message).toMatch(/status/);
    expect(parsed.errors[1]?.message).toMatch(/komisi/);
    expect(parsed.errors[1]?.message).toMatch(/waktu_pembelian/);
    expect(parsed.errors[2]?.message).toMatch(/dobel/);
  });

  it('menolak judul kolom yang tidak lengkap', () => {
    const parsed = parseCommissionCsv('order_id,komisi\nA,10\n');
    expect(parsed.rows).toEqual([]);
    expect(parsed.missingColumns).toEqual([
      'sub_id',
      'status',
      'nilai_pesanan',
      'waktu_pembelian',
    ]);
    expect(parsed.fileError).toMatch(/Kolom wajib belum ada/);
  });

  it('menolak pemisah titik koma', () => {
    const parsed = parseCommissionCsv(
      'order_id;sub_id;status;nilai_pesanan;komisi;waktu_pembelian\nA;b;selesai;1;1;2026-11-20T10:15:00+07:00\n',
    );
    expect(parsed.fileError).toMatch(/titik koma/);
  });

  it('membaca kutipan dan BOM', () => {
    const parsed = parseCommissionCsv(
      `\uFEFF${header}\n"ORD,1",instagram-a-01,selesai,1000,10,2026-11-20 10:15\n`,
    );
    expect(parsed.fileError).toBeNull();
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows[0]?.orderId).toBe('ORD,1');
    expect(parsed.rows[0]?.purchasedAt).toBe(Date.parse('2026-11-20T10:15:00+07:00'));
  });

  it('menolak komisi berpemisah ribuan', () => {
    const parsed = parseCommissionCsv(`${header}\nORD-1,instagram-a-01,selesai,259000,12.950,2026-11-20T10:15:00+07:00\n`);
    expect(parsed.rows).toEqual([]);
    expect(parsed.errors[0]?.message).toMatch(/komisi/);
  });

  it('menolak berkas kosong dan berkas tanpa baris data', () => {
    expect(parseCommissionCsv('').fileError).toMatch(/kosong/);
    expect(parseCommissionCsv(`${header}\n`).fileError).toMatch(/Tidak ada baris data/);
  });
});
