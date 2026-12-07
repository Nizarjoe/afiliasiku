import { describe, expect, it } from 'vitest';
import {
  CLICK_SAMPLE,
  CONVERSION_SAMPLE,
  applyMapping,
  guessMapping,
  readMatrix,
} from './importMap';

describe('pemetaan kolom impor', () => {
  it('memetakan judul gaya Shopee dan membaca komisi berpemisah', () => {
    const matrix = readMatrix(CONVERSION_SAMPLE);
    const headers = matrix[0] ?? [];
    const mapping = guessMapping(headers, 'conversion');
    expect(mapping['Order ID']).toBe('order_id');
    expect(mapping['Sub_id1']).toBe('sub_id_1');
    expect(mapping['Sub_id2']).toBe('sub_id_2');
    expect(mapping['Komisi Bersih (Rp)']).toBe('komisi');
    const parsed = applyMapping(matrix, mapping, 'conversion', new Set());
    expect(parsed.fileError).toBeNull();
    expect(parsed.errors).toEqual([]);
    expect(parsed.conversions).toHaveLength(3);
    expect(parsed.conversions[0]).toMatchObject({
      orderId: '2611281234A',
      subId: 'ig-p002-w49',
      status: 'selesai',
      commission: 6200,
    });
  });

  it('menolak order_id yang sudah ada', () => {
    const matrix = readMatrix(CONVERSION_SAMPLE);
    const mapping = guessMapping(matrix[0] ?? [], 'conversion');
    const parsed = applyMapping(matrix, mapping, 'conversion', new Set(['2611281234A']));
    expect(parsed.conversions.map((row) => row.orderId)).toEqual(['2611281777B', '2611281999C']);
    expect(parsed.errors[0]?.message).toMatch(/dobel/);
  });

  it('dedup klik per sub_id dan tanggal', () => {
    const matrix = readMatrix(CLICK_SAMPLE);
    const mapping = guessMapping(matrix[0] ?? [], 'click');
    const parsed = applyMapping(matrix, mapping, 'click', new Set());
    expect(parsed.fileError).toBeNull();
    expect(parsed.clicks).toHaveLength(2);
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0]?.message).toMatch(/sudah ada/);
  });
});
