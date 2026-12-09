import type { AdStats, PublicAdSlot } from '@doc-truyen/shared';
import type { PrismaClient } from '@doc-truyen/db';
import type { Redis } from 'ioredis';
import { vnDateKey } from '../../lib/time.ts';
import type { DailyStat } from '@doc-truyen/shared';

const SLOTS_CACHE_KEY = 'ads:slots:enabled:v2';
/** Một IP bấm cùng vị trí nhiều lần trong khoảng này chỉ tính 1 click (chống bấm dồn / bơm số). */
const CLICK_DEDUPE_SECONDS = 30;
const SLOTS_CACHE_TTL = 60;
/** Redis chỉ giữ vài ngày; số liệu lâu dài nằm ở AdStatDaily (job rollup-ad-stats). */
const STATS_TTL_SECONDS = 7 * 24 * 3600;

export const statsKey = (date: string): string => `ads:stats:${date}`;

type Json = Record<string, unknown>;

/** Kiểm tra lần hai khi redirect (dữ liệu cũ trong DB có thể chưa qua validate mới). */
export function isSafeTargetUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && u.username === '' && u.password === '' && u.hostname.includes('.');
  } catch {
    return false;
  }
}

export function createAdsService(prisma: PrismaClient, redis: Redis) {
  return {
    /** Slot đang bật, ĐẦY ĐỦ config (kể cả targetUrl). Chỉ dùng trong server. */
    async enabledSlots(): Promise<PublicAdSlot[]> {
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

    /**
     * Bản gửi ra trình duyệt: bỏ targetUrl. Web chỉ biết /ads/click/:key,
     * nên mọi click quảng cáo trực tiếp buộc phải đi qua server để được đếm.
     */
    async publicSlots(): Promise<PublicAdSlot[]> {
      const slots = await this.enabledSlots();
      return slots.map(({ config, ...rest }) => {
        const { targetUrl, ...pub } = config;
        return { ...rest, config: { ...pub, hasLink: typeof targetUrl === 'string' } };
      });
    },

    /**
     * Link đích cho click quảng cáo trực tiếp. URL chỉ lấy từ DB (admin nhập, đã validate https),
     * không bao giờ lấy từ query string: đó là cách tránh open redirect.
     * Trả null khi slot không tồn tại / tắt / không phải nguồn direct.
     */
    async clickTarget(slotKey: string, ip: string): Promise<string | null> {
      const slot = (await this.enabledSlots()).find((s) => s.key === slotKey);
      const target = slot?.config.targetUrl;
      if (!slot || slot.config.source !== 'direct' || typeof target !== 'string' || !isSafeTargetUrl(target)) return null;
      const fresh = await redis.set(`ads:click:seen:${slotKey}:${ip}`, '1', 'EX', CLICK_DEDUPE_SECONDS, 'NX');
      if (fresh === 'OK') {
        const key = statsKey(vnDateKey());
        await redis.multi().hincrby(key, `${slotKey}:click`, 1).expire(key, STATS_TTL_SECONDS).exec();
      }
      return target;
    },

    async invalidateSlots(): Promise<void> {
      await redis.del(SLOTS_CACHE_KEY);
    },

    /** Chỉ đếm cho slot đang bật, tránh người ngoài bơm số liệu cho key tùy ý. */
    async recordEvent(slotKey: string, type: 'impression' | 'click'): Promise<boolean> {
      const slot = (await this.enabledSlots()).find((s) => s.key === slotKey);
      if (!slot) return false;
      // Click của quảng cáo trực tiếp chỉ đếm ở server (clickTarget); trình duyệt tự báo thì bỏ qua để khỏi đếm đôi.
      if (type === 'click' && slot.config.source === 'direct') return false;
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
