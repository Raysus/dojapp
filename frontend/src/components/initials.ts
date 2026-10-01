export function initialsOf(value: string | null | undefined): string {
  const clean = (value ?? '').split('@')[0].trim();
  if (!clean) return '·';
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : clean.slice(0, 2);
  return letters.toUpperCase();
}
