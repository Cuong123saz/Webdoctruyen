import type { AdStats, PublicAdSlot } from '@doc-truyen/shared';
import type { PrismaClient } from '@doc-truyen/db';
import type { Redis } from 'ioredis';
import { vnDateKey } from '../../lib/time.ts';
import type { DailyStat } from '@doc-truyen/shared';

const SLOTS_CACHE_KEY = 'ads:slots:public';
const SLOTS_CACHE_TTL = 60;
/** Redis chỉ giữ vài ngày; số liệu lâu dài nằm ở AdStatDaily (job rollup-ad-stats). */
const STATS_TTL_SECONDS = 7 * 24 * 3600;

export const statsKey = (date: string): string => `ads:stats:${date}`;

type Json = Record<string, unknown>;

export function createAdsService(prisma: PrismaClient, redis: Redis) {
  return {
    async publicSlots(): Promise<PublicAdSlot[]> {
      const cached = await redis.get(SLOTS_CACHE_KEY);
      if (cached) return JSON.parse(cached) as PublicAdSlot[];
      const rows = await prisma.adSlot.findMany({
        where: { enabled: true },
        orderBy: { key: 'asc' },
        select: { key: true, format: true, device: true, config: true },
      });
      const slots = rows.map((r) => ({ ...r, config: (r.config ?? {}) as Json }));
      await redis.set(SLOTS_CACHE_KEY, JSON.stringify(slots), 'EX', SLOTS_CACHE_TTL);
      return slots;
    },

    async invalidateSlots(): Promise<void> {
      await redis.del(SLOTS_CACHE_KEY);
    },

    /** Chỉ đếm cho slot đang bật, tránh người ngoài bơm số liệu cho key tùy ý. */
    async recordEvent(slotKey: string, type: 'impression' | 'click'): Promise<boolean> {
      const slots = await this.publicSlots();
      if (!slots.some((s) => s.key === slotKey)) return false;
      const key = statsKey(vnDateKey());
      await redis.multi().hincrby(key, `${slotKey}:${type}`, 1).expire(key, STATS_TTL_SECONDS).exec();
      return true;
    },

    async recordUnlock(kind: 'granted' | 'no_fill'): Promise<void> {
      const key = statsKey(vnDateKey());
      await redis.multi().hincrby(key, `unlock:${kind}`, 1).expire(key, STATS_TTL_SECONDS).exec();
    },

    /** Ngày còn trong Redis (≤ 7 ngày) đọc Redis cho số mới nhất; cũ hơn đọc bảng AdStatDaily. */
    async stats(date: string = vnDateKey()): Promise<AdStats> {
      const raw = await redis.hgetall(statsKey(date));
      const slotKeys = await prisma.adSlot.findMany({ select: { key: true }, orderBy: { key: 'asc' } });
      if (Object.keys(raw).length === 0) {
        const day = new Date(`${date}T00:00:00Z`);
        const [rows, unlock] = await Promise.all([
          prisma.adStatDaily.findMany({ where: { date: day } }),
          prisma.unlockStatDaily.findUnique({ where: { date: day } }),
        ]);
        const bySlot = new Map(rows.map((r) => [r.slotKey, r]));
        return {
          date,
          slots: slotKeys.map(({ key }) => ({ slotKey: key, impressions: bySlot.get(key)?.impressions ?? 0, clicks: bySlot.get(key)?.clicks ?? 0 })),
          unlocks: { granted: unlock?.granted ?? 0, noFill: unlock?.noFill ?? 0 },
        };
      }
      const num = (field: string): number => Number(raw[field] ?? 0);
      return {
        date,
        slots: slotKeys.map(({ key }) => ({
          slotKey: key,
          impressions: num(`${key}:impression`),
          clicks: num(`${key}:click`),
        })),
        unlocks: { granted: num('unlock:granted'), noFill: num('unlock:no_fill') },
      };
    },

    /** Chuỗi số liệu N ngày gần nhất từ các bảng tổng hợp, cho biểu đồ dashboard. */
    async series(days: number): Promise<DailyStat[]> {
      const end = vnDateKey();
      const start = vnDateKey(new Date(Date.now() - (days - 1) * 86_400_000));
      const range = { gte: new Date(`${start}T00:00:00Z`), lte: new Date(`${end}T00:00:00Z`) };
      const [ads, unlocks, views] = await Promise.all([
        prisma.adStatDaily.groupBy({ by: ['date'], where: { date: range }, _sum: { impressions: true, clicks: true } }),
        prisma.unlockStatDaily.findMany({ where: { date: range } }),
        prisma.chapterViewDaily.groupBy({ by: ['date'], where: { date: range }, _sum: { views: true } }),
      ]);
      const key = (d: Date) => d.toISOString().slice(0, 10);
      const out: DailyStat[] = [];
      for (let i = days - 1; i >= 0; i--) {
        const date = vnDateKey(new Date(Date.now() - i * 86_400_000));
        const a = ads.find((r) => key(r.date) === date);
        const u = unlocks.find((r) => key(r.date) === date);
        const v = views.find((r) => key(r.date) === date);
        out.push({
          date,
          impressions: a?._sum.impressions ?? 0,
          clicks: a?._sum.clicks ?? 0,
          unlocksGranted: u?.granted ?? 0,
          unlocksNoFill: u?.noFill ?? 0,
          views: v?._sum.views ?? 0,
        });
      }
      return out;
    },
  };
}

export type AdsService = ReturnType<typeof createAdsService>;
