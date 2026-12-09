import type { AdCampaignStatus, AdDailyRow, AdStats, PublicAdSlot } from '@doc-truyen/shared';
import type { PrismaClient } from '@doc-truyen/db';
import type { Redis } from 'ioredis';
import { vnDateKey } from '../../lib/time.ts';
import type { DailyStat } from '@doc-truyen/shared';

const SLOTS_CACHE_KEY = 'ads:slots:enabled:v3';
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

/** Chiến dịch trong cache server. Có targetUrl nên KHÔNG BAO GIỜ trả nguyên ra ngoài. */
export interface CachedCampaign {
  id: string;
  sponsor: string | null;
  cta: string | null;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  targetUrl: string;
  startsAt: string | null;
  endsAt: string | null;
  weight: number;
}

interface CachedSlot extends Omit<PublicAdSlot, 'campaigns'> {
  campaigns: CachedCampaign[];
}

type CampaignTimes = { enabled: boolean; startsAt: Date | string | null; endsAt: Date | string | null };

/** Trạng thái theo lịch. endsAt là mốc loại trừ: endsAt = 00:00 ngày 1/1 nghĩa là chạy hết 31/12. */
export function campaignStatus(c: CampaignTimes, now: Date = new Date()): AdCampaignStatus {
  if (!c.enabled) return 'paused';
  if (c.startsAt && new Date(c.startsAt) > now) return 'scheduled';
  if (c.endsAt && new Date(c.endsAt) <= now) return 'ended';
  return 'running';
}

const isLive = (c: CachedCampaign, now: Date): boolean => campaignStatus({ ...c, enabled: true }, now) === 'running';

/** Các ngày YYYY-MM-DD (giờ VN) từ days-1 ngày trước đến hôm nay. */
export function lastDays(days: number, now: number = Date.now()): string[] {
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(vnDateKey(new Date(now - i * 86_400_000)));
  return out;
}

const dayDate = (d: string): Date => new Date(`${d}T00:00:00Z`);
const dayKey = (d: Date): string => d.toISOString().slice(0, 10);

export function createAdsService(prisma: PrismaClient, redis: Redis) {
  /** Bộ đếm Redis của nhiều ngày một lượt (pipeline). Ngày rỗng nghĩa là đã quá hạn giữ, đọc DB. */
  async function redisDays(dates: string[]): Promise<Map<string, Record<string, string>>> {
    const pipe = redis.pipeline();
    for (const d of dates) pipe.hgetall(statsKey(d));
    const res = (await pipe.exec()) ?? [];
    const out = new Map<string, Record<string, string>>();
    dates.forEach((d, i) => {
      const v = res[i]?.[1] as Record<string, string> | undefined;
      if (v && Object.keys(v).length > 0) out.set(d, v);
    });
    return out;
  }

  /** Ghép số liệu ngày: Redis (mới nhất) đè lên bảng tổng hợp. */
  function mergeDays(
    dates: string[],
    redisByDay: Map<string, Record<string, string>>,
    prefix: string,
    db: Map<string, { impressions: number; clicks: number }>,
  ): AdDailyRow[] {
    return dates.map((date) => {
      const raw = redisByDay.get(date);
      if (raw) return { date, impressions: Number(raw[`${prefix}:impression`] ?? 0), clicks: Number(raw[`${prefix}:click`] ?? 0) };
      const row = db.get(date);
      return { date, impressions: row?.impressions ?? 0, clicks: row?.clicks ?? 0 };
    });
  }

  async function incr(fields: string[]): Promise<void> {
    const key = statsKey(vnDateKey());
    const m = redis.multi();
    for (const f of fields) m.hincrby(key, f, 1);
    await m.expire(key, STATS_TTL_SECONDS).exec();
  }

  return {
    /** Slot đang bật kèm chiến dịch đang bật (chưa lọc lịch), ĐẦY ĐỦ targetUrl. Chỉ dùng trong server. */
    async enabledSlots(): Promise<CachedSlot[]> {
      const cached = await redis.get(SLOTS_CACHE_KEY);
      if (cached) return JSON.parse(cached) as CachedSlot[];
      const rows = await prisma.adSlot.findMany({
        where: { enabled: true },
        orderBy: { key: 'asc' },
        select: {
          key: true,
          format: true,
          device: true,
          config: true,
          campaigns: {
            where: { enabled: true },
            orderBy: { createdAt: 'asc' },
            select: { id: true, sponsor: true, cta: true, imageUrl: true, mobileImageUrl: true, targetUrl: true, startsAt: true, endsAt: true, weight: true },
          },
        },
      });
      const slots: CachedSlot[] = rows.map((r) => ({
        ...r,
        config: (r.config ?? {}) as Json,
        campaigns: r.campaigns.map((c) => ({ ...c, startsAt: c.startsAt?.toISOString() ?? null, endsAt: c.endsAt?.toISOString() ?? null })),
      }));
      // Lịch chạy lọc SAU cache (theo giờ lúc request) nên cache 60 giây không làm chiến dịch chạy lố giờ.
      await redis.set(SLOTS_CACHE_KEY, JSON.stringify(slots), 'EX', SLOTS_CACHE_TTL);
      return slots;
    },

    /**
     * Bản gửi ra trình duyệt: chỉ chiến dịch đang trong lịch, bỏ targetUrl.
     * Web chỉ biết /ads/click/:slotKey/:campaignId nên mọi click phải qua server để được đếm.
     */
    async publicSlots(now: Date = new Date()): Promise<PublicAdSlot[]> {
      const slots = await this.enabledSlots();
      return slots.map((slot) => ({
        ...slot,
        campaigns:
          slot.config.source === 'direct'
            ? slot.campaigns.filter((c) => isLive(c, now)).map(({ targetUrl: _t, startsAt: _s, endsAt: _e, ...pub }) => pub)
            : [],
      }));
    },

    /**
     * Link đích khi click. URL chỉ lấy từ DB (đã validate https), không bao giờ từ query string:
     * đó là cách tránh open redirect. Trả null khi slot/chiến dịch không còn chạy.
     */
    async clickTarget(slotKey: string, campaignId: string, ip: string, now: Date = new Date()): Promise<string | null> {
      const slot = (await this.enabledSlots()).find((s) => s.key === slotKey);
      if (!slot || slot.config.source !== 'direct') return null;
      const campaign = slot.campaigns.find((c) => c.id === campaignId);
      if (!campaign || !isLive(campaign, now) || !isSafeTargetUrl(campaign.targetUrl)) return null;
      const fresh = await redis.set(`ads:click:seen:${campaignId}:${ip}`, '1', 'EX', CLICK_DEDUPE_SECONDS, 'NX');
      if (fresh === 'OK') await incr([`${slotKey}:click`, `c:${campaignId}:click`]);
      return campaign.targetUrl;
    },

    async invalidateSlots(): Promise<void> {
      await redis.del(SLOTS_CACHE_KEY);
    },

    /** Chỉ đếm cho slot đang bật (và chiến dịch thuộc slot đó), tránh người ngoài bơm số liệu cho key tùy ý. */
    async recordEvent(slotKey: string, type: 'impression' | 'click', campaignId?: string): Promise<boolean> {
      const slot = (await this.enabledSlots()).find((s) => s.key === slotKey);
      if (!slot) return false;
      // Click của quảng cáo trực tiếp chỉ đếm ở server (clickTarget); trình duyệt tự báo thì bỏ qua để khỏi đếm đôi.
      if (type === 'click' && slot.config.source === 'direct') return false;
      const fields = [`${slotKey}:${type}`];
      if (campaignId && slot.campaigns.some((c) => c.id === campaignId)) fields.push(`c:${campaignId}:${type}`);
      await incr(fields);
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

    /** Hiển thị / nhấp theo ngày của từng vị trí, N ngày gần nhất. */
    async slotHistory(days: number): Promise<{ from: string; to: string; slots: { slotKey: string; days: AdDailyRow[] }[] }> {
      const dates = lastDays(days);
      const [slotRows, dbRows, fromRedis] = await Promise.all([
        prisma.adSlot.findMany({ select: { key: true }, orderBy: { key: 'asc' } }),
        prisma.adStatDaily.findMany({ where: { date: { gte: dayDate(dates[0]!), lte: dayDate(dates.at(-1)!) } } }),
        redisDays(dates),
      ]);
      return {
        from: dates[0]!,
        to: dates.at(-1)!,
        slots: slotRows.map(({ key }) => {
          const db = new Map(dbRows.filter((r) => r.slotKey === key).map((r) => [dayKey(r.date), r]));
          return { slotKey: key, days: mergeDays(dates, fromRedis, key, db) };
        }),
      };
    },

    /** Số liệu theo ngày của một chiến dịch, để gửi báo cáo cho nhà tài trợ. */
    async campaignDays(campaignId: string, days: number): Promise<AdDailyRow[]> {
      const dates = lastDays(days);
      const [dbRows, fromRedis] = await Promise.all([
        prisma.adCampaignStatDaily.findMany({ where: { campaignId, date: { gte: dayDate(dates[0]!), lte: dayDate(dates.at(-1)!) } } }),
        redisDays(dates),
      ]);
      return mergeDays(dates, fromRedis, `c:${campaignId}`, new Map(dbRows.map((r) => [dayKey(r.date), r])));
    },

    /** Chuỗi số liệu N ngày gần nhất từ các bảng tổng hợp, cho biểu đồ dashboard. */
    async series(days: number): Promise<DailyStat[]> {
      const dates = lastDays(days);
      const start = dates[0]!;
      const end = dates.at(-1)!;
      const range = { gte: new Date(`${start}T00:00:00Z`), lte: new Date(`${end}T00:00:00Z`) };
      const [ads, unlocks, views] = await Promise.all([
        prisma.adStatDaily.groupBy({ by: ['date'], where: { date: range }, _sum: { impressions: true, clicks: true } }),
        prisma.unlockStatDaily.findMany({ where: { date: range } }),
        prisma.chapterViewDaily.groupBy({ by: ['date'], where: { date: range }, _sum: { views: true } }),
      ]);
      const key = dayKey;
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
