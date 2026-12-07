import { isoWeekWib } from './dates';

const SUB_ID_MAX = 50;

export function slugPart(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export type SubIdResult =
  | { ok: true; subId: string; week: number }
  | { ok: false; reason: string };

export function buildSubId(platform: string, productTitle: string, at: number): SubIdResult {
  if (!Number.isFinite(at)) {
    return { ok: false, reason: 'Tanggal acuan tidak terbaca.' };
  }
  const platformSlug = slugPart(platform);
  const productSlug = slugPart(productTitle);
  if (!platformSlug) {
    return { ok: false, reason: 'Nama platform kosong setelah dibersihkan.' };
  }
  if (!productSlug) {
    return { ok: false, reason: 'Nama produk kosong setelah dibersihkan. Pakai huruf atau angka.' };
  }
  const week = isoWeekWib(at);
  const weekText = String(week).padStart(2, '0');
  const prefix = `${platformSlug}-`;
  const suffix = `-${weekText}`;
  const room = SUB_ID_MAX - prefix.length - suffix.length;
  if (room < 1) {
    return { ok: false, reason: 'Nama platform terlalu panjang untuk sub_id (maks 50 karakter).' };
  }
  const trimmedProduct = productSlug.slice(0, room).replace(/-+$/g, '');
  if (!trimmedProduct) {
    return { ok: false, reason: 'Nama produk tidak muat di sub_id.' };
  }
  const subId = `${prefix}${trimmedProduct}${suffix}`;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(subId) || subId.length > SUB_ID_MAX) {
    return { ok: false, reason: 'sub_id gagal disusun. Hanya huruf kecil, angka, dan tanda hubung.' };
  }
  return { ok: true, subId, week };
}

export function exampleCustomLink(shopeeUrl: string, subId: string): string | null {
  let url: URL;
  try {
    url = new URL(shopeeUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  const allowed =
    host === 'shopee.co.id' ||
    host.endsWith('.shopee.co.id') ||
    host === 'shopee.com' ||
    host.endsWith('.shopee.com');
  if (!allowed) return null;
  url.searchParams.set('sub_id', subId);
  return url.toString();
}

export function shopeeUrlError(input: string): string | null {
  if (exampleCustomLink(input, 'cek')) return null;
  return 'URL harus https ke host shopee.co.id. Demo tidak mengambil data dari halaman itu.';
}
