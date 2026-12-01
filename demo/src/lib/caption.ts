export const DISCLOSURE =
  'Tautan affiliate. Saya mendapat komisi jika ada pembelian lewat tautan ini.';

export function normalizeCaption(input: string): string {
  return input.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function applyDisclosure(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DISCLOSURE;
  if (normalizeCaption(trimmed).includes('affiliate')) return trimmed;
  return `${trimmed}\n\n${DISCLOSURE}`;
}

export function sameCaption(a: string, b: string): boolean {
  const left = normalizeCaption(a);
  const right = normalizeCaption(b);
  return left.length > 0 && left === right;
}

export function substantive(raw: string): boolean {
  return raw.trim().length >= 20;
}
