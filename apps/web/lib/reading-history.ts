const key = (slug: string): string => `history:${slug}`;

export function readLastChapter(slug: string): number | null {
  if (typeof window === 'undefined') return null;
  const v = Number(window.localStorage.getItem(key(slug)));
  return Number.isInteger(v) && v > 0 ? v : null;
}

export function saveLastChapter(slug: string, number: number): void {
  window.localStorage.setItem(key(slug), String(number));
}

const posKey = (slug: string, n: number): string => `pos:${slug}:${n}`;

export function readScrollRatio(slug: string, n: number): number {
  const v = Number(window.localStorage.getItem(posKey(slug, n)));
  return Number.isFinite(v) && v > 0 && v < 1 ? v : 0;
}

export function saveScrollRatio(slug: string, n: number, ratio: number): void {
  window.localStorage.setItem(posKey(slug, n), ratio.toFixed(4));
}
