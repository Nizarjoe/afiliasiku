export const REQUIRED_COLUMNS = [
  'order_id',
  'sub_id',
  'status',
  'nilai_pesanan',
  'komisi',
  'waktu_pembelian',
] as const;

export type CsvStatus = 'selesai' | 'tertunda' | 'dibatalkan';

export type ParsedRow = {
  line: number;
  orderId: string;
  subId: string;
  status: CsvStatus;
  orderValue: number;
  commission: number;
  purchasedAt: number;
};

export type RowError = {
  line: number;
  message: string;
};

export type CsvParse = {
  fileError: string | null;
  missingColumns: string[];
  rows: ParsedRow[];
  errors: RowError[];
};

const STATUSES = new Set<CsvStatus>(['selesai', 'tertunda', 'dibatalkan']);
const MAX_CHARS = 1_000_000;

export function parseCommissionCsv(text: string): CsvParse {
  const empty = (): CsvParse => ({
    fileError: null,
    missingColumns: [],
    rows: [],
    errors: [],
  });

  if (text.length > MAX_CHARS) {
    return { ...empty(), fileError: 'Berkas terlalu besar untuk demo (maks 1.000.000 karakter).' };
  }

  const stripped = text.replace(/^\uFEFF/, '');
  if (stripped.trim() === '') {
    return { ...empty(), fileError: 'Berkas kosong.' };
  }

  const comma = (stripped.match(/,/g) ?? []).length;
  const semi = (stripped.match(/;/g) ?? []).length;
  if (semi > comma) {
    return {
      ...empty(),
      fileError: 'Berkas ini memakai titik koma. Demo membaca pemisah koma.',
    };
  }

  const table = parseCsvMatrix(stripped);
  const header = table[0];
  if (!header || header.every((cell) => cell.trim() === '')) {
    return { ...empty(), fileError: 'Baris judul kolom tidak ada.' };
  }

  const names = header.map((cell) => cell.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((col) => !names.includes(col));
  if (missing.length > 0) {
    return {
      ...empty(),
      missingColumns: [...missing],
      fileError: `Kolom wajib belum ada: ${missing.join(', ')}.`,
    };
  }

  const index = new Map<string, number>();
  names.forEach((name, i) => {
    if (!index.has(name)) index.set(name, i);
  });

  const rows: ParsedRow[] = [];
  const errors: RowError[] = [];
  const seen = new Set<string>();

  for (let r = 1; r < table.length; r += 1) {
    const cells = table[r];
    if (!cells || cells.every((cell) => cell.trim() === '')) continue;
    const line = r + 1;
    const read = (col: string): string => {
      const at = index.get(col);
      if (at === undefined) return '';
      return (cells[at] ?? '').trim();
    };

    const problems: string[] = [];
    const orderId = read('order_id');
    const subIdRaw = read('sub_id').toLowerCase();
    const statusRaw = read('status').toLowerCase();
    const nilaiRaw = read('nilai_pesanan');
    const komisiRaw = read('komisi');
    const waktuRaw = read('waktu_pembelian');

    if (!orderId) problems.push('order_id kosong');
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(subIdRaw)) {
      problems.push('sub_id hanya huruf kecil, angka, dan tanda hubung');
    }
    if (!STATUSES.has(statusRaw as CsvStatus)) {
      problems.push('status harus selesai, tertunda, atau dibatalkan');
    }
    const orderValue = readRupiah(nilaiRaw);
    if (orderValue === null) {
      problems.push('nilai_pesanan harus bilangan bulat Rupiah tanpa pemisah, contoh 259000');
    }
    const commission = readRupiah(komisiRaw);
    if (commission === null) {
      problems.push('komisi harus bilangan bulat Rupiah tanpa pemisah, contoh 12950');
    }
    const purchasedAt = readTime(waktuRaw);
    if (purchasedAt === null) {
      problems.push('waktu_pembelian tidak valid. Contoh 2026-11-20T10:15:00+07:00');
    }
    if (orderId && seen.has(orderId)) problems.push(`order_id ${orderId} dobel di berkas ini`);

    if (orderId) seen.add(orderId);

    if (
      problems.length > 0 ||
      orderValue === null ||
      commission === null ||
      purchasedAt === null ||
      !STATUSES.has(statusRaw as CsvStatus)
    ) {
      errors.push({ line, message: `Baris ${line}: ${problems.join('; ')}.` });
      continue;
    }

    rows.push({
      line,
      orderId,
      subId: subIdRaw,
      status: statusRaw as CsvStatus,
      orderValue,
      commission,
      purchasedAt,
    });
  }

  if (rows.length === 0 && errors.length === 0) {
    return { ...empty(), fileError: 'Tidak ada baris data di bawah judul kolom.' };
  }

  return { fileError: null, missingColumns: [], rows, errors };
}

function readRupiah(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) return null;
  if (n > 1_000_000_000_000) return null;
  return n;
}

function readTime(raw: string): number | null {
  const zoned = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})?$/.exec(raw);
  if (!zoned) return null;
  const seconds = zoned[3] ?? '00';
  const zone = zoned[4] ?? '+07:00';
  const iso = `${zoned[1]}T${zoned[2]}:${seconds}${zone === 'Z' ? 'Z' : zone}`;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

export function parseCsvMatrix(src: string): string[][] {
  const text = src.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === undefined) break;
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
          continue;
        }
        inQuotes = false;
        continue;
      }
      cell += c;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      continue;
    }
    if (c === ',') {
      row.push(cell);
      cell = '';
      continue;
    }
    if (c === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      continue;
    }
    cell += c;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
