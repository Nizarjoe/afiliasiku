export function linkFill(customLinks: readonly (string | null | undefined)[]): {
  filled: number;
  total: number;
} {
  const total = 9;
  const filled = customLinks.filter((link) => Boolean(link && link.trim())).length;
  return { filled: Math.min(filled, total), total };
}

export function fillLabel(filled: number, total = 9): string {
  return `${filled}/${total}`;
}

export function subIdBlock(subIds: readonly string[]): string {
  return subIds.filter((item) => item.trim()).join('\n');
}

export function lastPostedPhrase(epochs: readonly number[], now: number): string {
  const finite = epochs.filter((item) => Number.isFinite(item));
  if (finite.length === 0) return 'Belum';
  const latest = Math.max(...finite);
  const days = Math.floor((now - latest) / 86_400_000);
  if (days <= 0) return 'Hari ini';
  if (days === 1) return '1 hari lalu';
  return `${days} hari lalu`;
}
