export function padNo(no: number): string {
  return String(no).padStart(2, '0');
}

/** Cocokkan "02", "2", "No.02", dan potongan nama. */
export function matchesBioQuery(no: number, title: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const padded = padNo(no);
  const haystack = `${padded} ${no} no.${padded} no.${no} ${title}`.toLowerCase();
  return haystack.includes(needle);
}
