import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';

describe('berkas XLSX', () => {
  it('membaca judul dan komisi dari lembar pertama', () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Order ID', 'Sub_id1', 'Sub_id2', 'Waktu Pesanan', 'Status', 'Komisi Bersih (Rp)'],
      ['ABC1', 'ig', 'p002-w49', '2026-11-28 10:12', 'Selesai', '6.200'],
    ]);
    const rows = XLSX.utils.sheet_to_json<(string | null)[]>(sheet, { header: 1, raw: false });
    expect(rows[0]?.[0]).toBe('Order ID');
    expect(rows[1]?.[5]).toBe('6.200');
  });
});
