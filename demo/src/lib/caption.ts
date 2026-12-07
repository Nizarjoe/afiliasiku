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

export function findIdenticalPairs(
  captions: readonly { platform: string; text: string }[],
): { a: string; b: string }[] {
  const pairs: { a: string; b: string }[] = [];
  for (let i = 0; i < captions.length; i += 1) {
    const left = captions[i];
    if (!left || !left.text.trim()) continue;
    for (let j = i + 1; j < captions.length; j += 1) {
      const right = captions[j];
      if (!right || !right.text.trim()) continue;
      if (sameCaption(applyDisclosure(left.text), applyDisclosure(right.text))) {
        pairs.push({ a: left.platform, b: right.platform });
      }
    }
  }
  return pairs;
}
