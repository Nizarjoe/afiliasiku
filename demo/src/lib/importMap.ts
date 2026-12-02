import { parseCsvMatrix } from './csv';
import { parseRupiahInput } from './format';
import type { CsvStatus } from './types';

export type ColumnField =
  | 'order_id'
  | 'sub_id'
  | 'sub_id_1'
  | 'sub_id_2'
  | 'status'
  | 'nilai_pesanan'
  | 'komisi'
  | 'waktu_pembelian'
  | 'tanggal'
  | 'klik'
  | 'ignore';

export type ImportKind = 'conversion' | 'click';

export type MappedConversion = {
  line: number;
  orderId: string;
  subId: string;
  status: CsvStatus;
  orderValue: number;
  commission: number;
  purchasedAt: number;
};

export type MappedClick = {
  line: number;
  subId: string;
  day: string;
  clicks: number;
};

export type MapIssue = { line: number; message: string };

export const CONVERSION_SAMPLE = [
  'Order ID,Sub_id1,Sub_id2,Waktu Pesanan,Status,Komisi Bersih (Rp)',
  '2611281234A,ig,p002-w49,2026-11-28 10:12,Selesai,6.200',
  '2611281777B,tt,p001-w48,2026-11-28 11:40,Tertunda,4.500',
  '2611281999C,pin,p003-w48,2026-11-28 13:05,Selesai,7.900',
].join('\n');

export const CLICK_SAMPLE = [
  'Sub_id,Tanggal,Klik',
  'instagram-botol-minum-49,2026-11-28,120',
  'tiktok-lampu-meja-49,2026-11-28,80',
  'instagram-botol-minum-49,2026-11-28,15',
].join('\n');

const CONVERSION_FIELDS: ColumnField[] = [
  'order_id',
  'sub_id',
  'sub_id_1',
  'sub_id_2',
  'waktu_pembelian',
  'status',
  'nilai_pesanan',
  'komisi',
  'ignore',
];

const CLICK_FIELDS: ColumnField[] = ['sub_id', 'tanggal', 'klik', 'ignore'];

export function fieldChoices(kind: ImportKind): ColumnField[] {
  return kind === 'click' ? CLICK_FIELDS : CONVERSION_FIELDS;
}

export function fieldLabel(field: ColumnField): string {
  const labels: Record<ColumnField, string> = {
    order_id: 'order_id',
    sub_id: 'sub_id',
    sub_id_1: 'sub_id_1',
    sub_id_2: 'sub_id_2',
    status: 'status',
    nilai_pesanan: 'nilai_pesanan',
    komisi: 'komisi',
    waktu_pembelian: 'waktu_pembelian',
    tanggal: 'tanggal',
    klik: 'klik',
    ignore: '(abaikan)',
  };
  return labels[field];
}

export function guessField(header: string, kind: ImportKind): ColumnField {
  const compact = header.toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (kind === 'click') {
    if (compact.includes('sub')) return 'sub_id';
    if (compact.includes('tanggal') || compact.includes('date') || compact === 'waktu') return 'tanggal';
    if (compact.includes('klik') || compact.includes('click')) return 'klik';
    return 'ignore';
  }
  if (compact.includes('order')) return 'order_id';
  if (compact.includes('subid1') || compact.includes('sub_id1')) return 'sub_id_1';
  if (compact.includes('subid2')) return 'sub_id_2';
  if (compact.endsWith('1') && compact.includes('sub')) return 'sub_id_1';
  if (compact.endsWith('2') && compact.includes('sub')) return 'sub_id_2';
  if (compact.includes('sub')) return 'sub_id';
  if (compact.includes('status')) return 'status';
  if (compact.includes('komisi')) return 'komisi';
  if (compact.includes('nilai') || compact.includes('gmv') || compact.includes('harga')) return 'nilai_pesanan';
  if (compact.includes('waktu') || compact.includes('tanggal') || compact.includes('date')) return 'waktu_pembelian';
  return 'ignore';
}

export function guessMapping(headers: readonly string[], kind: ImportKind): Record<string, ColumnField> {
  const map: Record<string, ColumnField> = {};
  headers.forEach((header) => {
    map[header] = guessField(header, kind);
  });
  return map;
}

export function readMatrix(text: string): string[][] {
  return parseCsvMatrix(text).filter((row) => row.some((cell) => cell.trim() !== ''));
}

export type MappedTable = {
  fileError: string | null;
  headers: string[];
  conversions: MappedConversion[];
  clicks: MappedClick[];
  errors: MapIssue[];
};

export function applyMapping(
  matrix: string[][],
  mapping: Record<string, ColumnField>,
  kind: ImportKind,
  existingKeys: ReadonlySet<string>,
): MappedTable {
  const headers = (matrix[0] ?? []).map((cell) => cell.trim());
  if (headers.length === 0 || headers.every((cell) => cell === '')) {
    return { fileError: 'Baris judul kolom tidak ada.', headers: [], conversions: [], clicks: [], errors: [] };
  }
  const used = new Set(headers.map((header) => mapping[header] ?? 'ignore'));
  if (kind === 'conversion') {
    const missing = ['order_id', 'status', 'komisi', 'waktu_pembelian'].filter((field) => !used.has(field as ColumnField));
    const hasSub = used.has('sub_id') || used.has('sub_id_1');
    if (!hasSub) missing.push('sub_id');
    if (missing.length > 0) {
      return {
        fileError: `Pemetaan belum lengkap: ${missing.join(', ')}.`,
        headers,
        conversions: [],
        clicks: [],
        errors: [],
      };
    }
  } else if (!used.has('sub_id') || !used.has('tanggal') || !used.has('klik')) {
    const missing = ['sub_id', 'tanggal', 'klik'].filter((field) => !used.has(field as ColumnField));
    return {
      fileError: `Pemetaan belum lengkap: ${missing.join(', ')}.`,
      headers,
      conversions: [],
      clicks: [],
      errors: [],
    };
  }

  const conversions: MappedConversion[] = [];
  const clicks: MappedClick[] = [];
  const errors: MapIssue[] = [];
  const seen = new Set<string>();

  for (let index = 1; index < matrix.length; index += 1) {
    const cells = matrix[index] ?? [];
    if (cells.every((cell) => cell.trim() === '')) continue;
    const line = index + 1;
    const read = (field: ColumnField): string => {
      const at = headers.findIndex((header) => (mapping[header] ?? 'ignore') === field);
      if (at < 0) return '';
      return (cells[at] ?? '').trim();
    };
    if (kind === 'click') {
      const subId = read('sub_id').toLowerCase();
      const day = normalizeDay(read('tanggal'));
      const clickRaw = read('klik').replace(/\./g, '');
      const problems: string[] = [];
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(subId)) problems.push('sub_id tidak valid');
      if (!day) problems.push('tanggal tidak valid. Contoh 2026-11-28');
      if (!/^\d+$/.test(clickRaw)) problems.push('klik harus bilangan bulat');
      const key = `${subId}|${day ?? ''}`;
      if (subId && day && (seen.has(key) || existingKeys.has(key))) {
        problems.push(`sub_id ${subId} pada ${day} sudah ada`);
      }
      if (problems.length > 0 || !day) {
        errors.push({ line, message: `Baris ${line}: ${problems.join('; ')}.` });
        if (subId && day) seen.add(key);
        continue;
      }
      seen.add(key);
      clicks.push({ line, subId, day, clicks: Number(clickRaw) });
      continue;
    }

    const orderId = read('order_id');
    const subId = joinSubId(read('sub_id'), read('sub_id_1'), read('sub_id_2'));
    const status = normalizeStatus(read('status'));
    const nilaiRaw = read('nilai_pesanan');
    const orderValue = nilaiRaw ? parseRupiahInput(nilaiRaw) : 0;
    const commission = parseRupiahInput(read('komisi'));
    const purchasedAt = parseWhen(read('waktu_pembelian'));
    const problems: string[] = [];
    if (!orderId) problems.push('order_id kosong');
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(subId)) problems.push('sub_id tidak valid');
    if (!status) problems.push('status harus selesai, tertunda, atau dibatalkan');
    if (nilaiRaw && orderValue === null) problems.push('nilai_pesanan tidak terbaca');
    if (commission === null) problems.push('komisi tidak terbaca. Contoh 6200 atau 6.200');
    if (purchasedAt === null) problems.push('waktu_pembelian tidak valid');
    if (orderId && (seen.has(orderId) || existingKeys.has(orderId))) {
      problems.push(`order_id ${orderId} dobel`);
    }
    if (problems.length > 0 || !status || commission === null || purchasedAt === null || orderValue === null) {
      errors.push({ line, message: `Baris ${line}: ${problems.join('; ')}.` });
      if (orderId) seen.add(orderId);
      continue;
    }
    seen.add(orderId);
    conversions.push({
      line,
      orderId,
      subId,
      status,
      orderValue,
      commission,
      purchasedAt,
    });
  }

  if (conversions.length === 0 && clicks.length === 0 && errors.length === 0) {
    return { fileError: 'Tidak ada baris data di bawah judul kolom.', headers, conversions, clicks, errors };
  }
  return { fileError: null, headers, conversions, clicks, errors };
}

function joinSubId(single: string, part1: string, part2: string): string {
  if (single.trim()) return single.trim().toLowerCase();
  const left = part1.trim().toLowerCase();
  const right = part2.trim().toLowerCase();
  if (left && right) return `${left}-${right}`.replace(/-+/g, '-');
  return (left || right).replace(/-+/g, '-');
}

function normalizeStatus(raw: string): CsvStatus | null {
  const value = raw.trim().toLowerCase();
  if (value === 'selesai') return 'selesai';
  if (value === 'tertunda') return 'tertunda';
  if (value === 'dibatalkan' || value === 'batal') return 'dibatalkan';
  return null;
}

function normalizeDay(raw: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function parseWhen(raw: string): number | null {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})?$/.exec(raw.trim());
  if (!match) return null;
  const seconds = match[3] ?? '00';
  const zone = match[4] ?? '+07:00';
  const iso = `${match[1]}T${match[2]}:${seconds}${zone === 'Z' ? 'Z' : zone}`;
  const time = Date.parse(iso);
  return Number.isFinite(time) ? time : null;
}
