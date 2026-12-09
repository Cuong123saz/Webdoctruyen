import type { AdminStoryListQuery } from '@doc-truyen/shared';

export type Search = Record<string, string | string[] | undefined>;

const VIEWS = ['active', 'trash', 'all'] as const;
const SORTS = ['updatedAt', 'createdAt', 'publishedAt', 'viewCount', 'title'] as const;
const PUBLISH = ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'HIDDEN'] as const;
const STATUS = ['ONGOING', 'COMPLETED', 'PAUSED'] as const;

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);
function pick<T extends string>(v: string | undefined, allowed: readonly T[]): T | undefined {
  return allowed.includes(v as T) ? (v as T) : undefined;
}

/**
 * Đọc bộ lọc từ URL (link chia sẻ được, F5 không mất lọc). Giá trị lạ bị bỏ qua thay vì
 * chuyển thẳng cho API: API cũng validate lại, đây chỉ để trang không lỗi 400 vì URL gõ tay.
 */
export function parseStoryQuery(sp: Search): AdminStoryListQuery {
  const page = Number(one(sp.page));
  return {
    view: pick(one(sp.view), VIEWS) ?? 'active',
    q: one(sp.q)?.slice(0, 200) || undefined,
    publishState: pick(one(sp.publishState), PUBLISH),
    status: pick(one(sp.status), STATUS),
    genre: one(sp.genre)?.slice(0, 120) || undefined,
    sort: pick(one(sp.sort), SORTS) ?? 'updatedAt',
    order: one(sp.order) === 'asc' ? 'asc' : 'desc',
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: 20,
  };
}

export function storyQueryString(q: AdminStoryListQuery): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v));
  return p.toString();
}
