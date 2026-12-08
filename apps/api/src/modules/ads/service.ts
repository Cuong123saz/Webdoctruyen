import type { AdStats, PublicAdSlot } from '@doc-truyen/shared';
import type { PrismaClient } from '@doc-truyen/db';
import type { Redis } from 'ioredis';
import { vnDateKey } from '../../lib/time.ts';

const SLOTS_CACHE_KEY = 'ads:slots:public';
const SLOTS_CACHE_TTL = 60;
const STATS_TTL_SECONDS = 90 * 24 * 3600;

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

    async stats(date: string = vnDateKey()): Promise<AdStats> {
      const raw = await redis.hgetall(statsKey(date));
      const slotKeys = await prisma.adSlot.findMany({ select: { key: true }, orderBy: { key: 'asc' } });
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
  };
}

export type AdsService = ReturnType<typeof createAdsService>;
