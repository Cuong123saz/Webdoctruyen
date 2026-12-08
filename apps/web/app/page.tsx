import Link from 'next/link';
import type { StorySummary } from '@doc-truyen/shared';
import { StoryCover } from '@/components/story/cover';
import { apiGet } from '@/lib/api-server';
import { formatCompact, STATUS_LABEL, timeAgo } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [latest, popular] = await Promise.all([
    apiGet<StorySummary[]>('/stories?sort=latest&limit=12'),
    apiGet<StorySummary[]>('/stories?sort=popular&limit=10'),
  ]);
  const featured = popular[0];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      {featured && (
        <section className="mb-10 grid gap-6 overflow-hidden rounded-2xl bg-gradient-to-br from-stone-900 to-stone-800 p-6 text-white md:grid-cols-[180px_1fr] md:p-8">
          <StoryCover title={featured.title} slug={featured.slug} coverUrl={featured.coverUrl} className="hidden md:flex" />
          <div className="flex flex-col justify-center">
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-orange-300">Truyện nổi bật</p>
            <h1 className="font-[family-name:var(--font-literata)] text-3xl font-bold md:text-4xl">{featured.title}</h1>
            <p className="mt-1 text-sm text-stone-300">{featured.authorName} · {featured.genres.join(', ')}</p>
            <p className="mt-4 line-clamp-3 max-w-2xl text-stone-200">{featured.description}</p>
            <div className="mt-6 flex gap-3">
              <Link href={`/truyen/${featured.slug}/chuong/1`} className="rounded-lg bg-brand-500 px-5 py-2.5 font-semibold hover:bg-brand-600">Đọc từ đầu</Link>
              <Link href={`/truyen/${featured.slug}`} className="rounded-lg border border-white/30 px-5 py-2.5 hover:bg-white/10">Xem chi tiết</Link>
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-10 lg:grid-cols-[1fr_300px]">
        <section>
          <h2 className="mb-4 text-xl font-bold">Mới cập nhật</h2>
          <ul className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4">
            {latest.map((s) => (
              <li key={s.id}>
                <Link href={`/truyen/${s.slug}`} className="group block">
                  <StoryCover title={s.title} slug={s.slug} coverUrl={s.coverUrl} className="transition group-hover:-translate-y-1 group-hover:shadow-lg" />
                  <h3 className="mt-2 line-clamp-1 font-semibold group-hover:text-brand-600">{s.title}</h3>
                  <p className="text-xs text-stone-500">
                    Chương {s.chapterCount} · {timeAgo(s.lastChapterAt)}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <aside id="xep-hang">
          <h2 className="mb-4 text-xl font-bold">Bảng xếp hạng</h2>
          <ol className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {popular.map((s, i) => (
              <li key={s.id}>
                <Link href={`/truyen/${s.slug}`} className="flex items-center gap-3 px-4 py-3 hover:bg-stone-50">
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${i < 3 ? 'bg-brand-600 text-white' : 'bg-stone-100 text-stone-500'}`}>{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.title}</span>
                    <span className="text-xs text-stone-500">{formatCompact(s.viewCount)} lượt đọc · {STATUS_LABEL[s.status]}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </main>
  );
}
