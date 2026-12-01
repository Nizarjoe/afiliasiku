import { pad2, wibParts } from './dates';

const MONTH = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  month: 'short',
});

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
