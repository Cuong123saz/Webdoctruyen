/** Bìa tạo từ tên truyện khi chưa có ảnh: màu cố định theo slug để không đổi giữa các lần tải. */
const PALETTES = [
  ['#7c2d12', '#ea580c'],
  ['#1e3a8a', '#3b82f6'],
  ['#064e3b', '#10b981'],
  ['#581c87', '#a855f7'],
  ['#831843', '#ec4899'],
  ['#134e4a', '#14b8a6'],
] as const;

function hash(s: string): number {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

export function StoryCover({ title, slug, coverUrl, className = '' }: { title: string; slug: string; coverUrl: string | null; className?: string }) {
  if (coverUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={coverUrl} alt={title} className={`aspect-[3/4] w-full rounded-lg object-cover ${className}`} />;
  }
  const [from, to] = PALETTES[hash(slug) % PALETTES.length] ?? PALETTES[0];
  return (
    <div
      aria-hidden
      className={`relative flex aspect-[3/4] w-full items-end overflow-hidden rounded-lg p-3 shadow-sm ${className}`}
      style={{ background: `linear-gradient(160deg, ${from}, ${to})` }}
    >
      <div className="absolute inset-x-0 top-0 h-1/2 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.25),transparent_60%)]" />
      <span className="relative font-[family-name:var(--font-literata)] text-lg font-semibold leading-tight text-white drop-shadow">{title}</span>
    </div>
  );
}
