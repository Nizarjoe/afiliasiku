import { pad2, wibParts } from './dates';

const MONTH = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  month: 'short',
});

/** Terima 259000, 89.000, dan Rp89.000. Kosong atau 0 tidak lolos. */
export function parseRupiahInput(raw: string): number | null {
  const compact = raw.trim().toLowerCase().replace(/\s+/g, '').replace(/^rp/, '');
  if (!compact || compact.includes(',')) return null;
  const body = /^\d{1,3}(\.\d{3})+$/.test(compact) ? compact.replace(/\./g, '') : compact;
  if (!/^\d+$/.test(body)) return null;
  const value = Number(body);
  if (!Number.isSafeInteger(value) || value <= 0 || value > 1_000_000_000_000) return null;
  return value;
}

export function formatRupiah(value: number): string {
  const negative = value < 0;
  const body = Math.abs(Math.round(value))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}Rp ${body}`;
}

export function formatWib(epoch: number): string {
  const p = wibParts(epoch);
  const month = MONTH.format(epoch).replace(/\.$/, '');
  return `${p.day} ${month} ${p.year}, ${pad2(p.hour)}.${pad2(p.minute)} WIB`;
}

export function formatWibDate(epoch: number): string {
  const p = wibParts(epoch);
  const month = MONTH.format(epoch).replace(/\.$/, '');
  return `${p.day} ${month} ${p.year}`;
}

export function formatDuration(ms: number): string {
  const abs = Math.abs(ms);
  const hours = Math.floor(abs / 3_600_000);
  const minutes = Math.floor((abs % 3_600_000) / 60_000);
  if (hours <= 0) return `${minutes} menit`;
  if (minutes === 0) return `${hours} jam`;
  return `${hours} jam ${minutes} menit`;
}
