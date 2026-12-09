import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { cleanupExpiredUnlocks } from '../src/jobs/cleanup.ts';
import { rollupAdStats } from '../src/jobs/stats-rollup.ts';
import { flushViews } from '../src/jobs/view-flusher.ts';
import { loadEnv } from '../src/config/env.ts';
import { createStorage } from '../src/lib/storage.ts';
import { vnDateKey } from '../src/lib/time.ts';
import { createAdsService } from '../src/modules/ads/service.ts';
import { CookieJar, createTestApp } from './helpers.ts';

describe('dữ liệu cho quy mô lớn', () => {
  let app: FastifyInstance;
  const jar = new CookieJar();
  let storyId = '';
  const run = Date.now().toString(36);
  const slug = `truyen-scale-${run}`;
  let chapterIds: string[] = [];

  const call = async (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) => {
    const res = await app.inject({ method, url, payload, headers: { cookie: jar.header() } });
    jar.store(res);
    return res;
  };

  beforeAll(async () => {
    app = await createTestApp({ VIEW_COOLDOWN_SECONDS: '600' });
    await call('POST', '/auth/login', { email: 'editor@demo.local', password: 'editor12345' });
    storyId = (
      await call('POST', '/admin/stories', {
        title: `Truyện Scale ${run}`,
        authorName: 'Tác Giả',
        description: 'x',
        genres: [],
        freeChapterCount: 100,
        status: 'ONGOING',
        publishState: 'PUBLISHED',
      })
    ).json().id;
    await call('POST', `/admin/stories/${storyId}/chapters/bulk`, {
      publishState: 'PUBLISHED',
      chapters: [1, 2, 3, 4, 5].map((n) => ({ title: `C${n}`, contentText: `Nội dung ${n}.` })),
    });
    chapterIds = ((await call('GET', `/admin/stories/${storyId}/chapters`)).json() as { id: string }[]).map((c) => c.id);
  });
  afterAll(async () => {
    await app.close();
  });

  describe('mục lục phân trang theo con trỏ', () => {
    it('đi hết các trang bằng nextCursor', async () => {
      const pages: number[][] = [];
      let after = 0;
      for (;;) {
        const res = (await app.inject({ method: 'GET', url: `/stories/${slug}/chapters?after=${after}&limit=2` })).json() as {
          chapters: { number: number }[];
          nextCursor: number | null;
        };
        pages.push(res.chapters.map((c) => c.number));
        if (res.nextCursor === null) break;
        after = res.nextCursor;
      }
      expect(pages).toEqual([[1, 2], [3, 4], [5]]);
    });

    it('trang truyện chỉ kèm trang đầu của mục lục', async () => {
      const detail = (await app.inject({ method: 'GET', url: `/stories/${slug}` })).json();
      expect(detail.chapters).toHaveLength(5);
      expect(detail.chaptersNextCursor).toBeNull();
    });
  });

  describe('gom lượt xem', () => {
    it('một lô: cộng chương, cộng truyện, ghi bảng theo ngày; Redis sạch sau flush', async () => {
      for (const n of [1, 1, 2]) {
        // mỗi lần một người đọc ẩn danh mới
        await app.inject({ method: 'POST', url: `/stories/${slug}/chapters/${n}/track-view` });
      }
      expect(await flushViews(app)).toBe(2);
      expect(await app.redis.exists('views:chapter')).toBe(0);

      const story = await app.prisma.story.findUniqueOrThrow({ where: { id: storyId }, select: { viewCount: true } });
      expect(story.viewCount).toBe(3n);
      const daily = await app.prisma.chapterViewDaily.findMany({ where: { storyId }, orderBy: { views: 'desc' } });
      expect(daily.map((d) => [d.chapterId, d.views])).toEqual([
        [chapterIds[0], 2],
        [chapterIds[1], 1],
      ]);
      expect(daily[0]?.date.toISOString().slice(0, 10)).toBe(vnDateKey());

      // Lần flush sau trong cùng ngày cộng dồn vào cùng dòng
      await app.inject({ method: 'POST', url: `/stories/${slug}/chapters/1/track-view` });
      await flushViews(app);
      const row = await app.prisma.chapterViewDaily.findFirstOrThrow({ where: { chapterId: chapterIds[0] } });
      expect(row.views).toBe(3);
    });

    it('xử lý nốt hash :flushing: còn sót khi process chết giữa chừng', async () => {
      await app.redis.hset('views:chapter:flushing:crashed', chapterIds[4]!, '7');
      await flushViews(app);
      const c = await app.prisma.chapter.findUniqueOrThrow({ where: { id: chapterIds[4] }, select: { viewCount: true } });
      expect(c.viewCount).toBe(7n);
      expect(await app.redis.exists('views:chapter:flushing:crashed')).toBe(0);
    });

    it('không có gì để flush thì không làm gì', async () => {
      expect(await flushViews(app)).toBe(0);
    });
  });

  describe('thống kê quảng cáo', () => {
    it('rollup ghi đè nên chạy lại nhiều lần vẫn đúng; ngày cũ đọc từ Postgres', async () => {
      const date = '2026-01-15';
      await app.redis.hset(`ads:stats:${date}`, {
        'reader.top:impression': '120',
        'reader.top:click': '4',
        'c:camp_scale_1:impression': '80',
        'c:camp_scale_1:click': '3',
        'unlock:granted': '9',
        'unlock:no_fill': '1',
      });
      await rollupAdStats(app, date);
      await rollupAdStats(app, date);
      const row = await app.prisma.adStatDaily.findUniqueOrThrow({ where: { date_slotKey: { date: new Date(`${date}T00:00:00Z`), slotKey: 'reader.top' } } });
      expect([row.impressions, row.clicks]).toEqual([120, 4]);
      // Bộ đếm theo chiến dịch không bị lẫn thành một "slot" tên c:...
      const camp = await app.prisma.adCampaignStatDaily.findUniqueOrThrow({ where: { campaignId_date: { campaignId: 'camp_scale_1', date: new Date(`${date}T00:00:00Z`) } } });
      expect([camp.impressions, camp.clicks]).toEqual([80, 3]);
      expect(await app.prisma.adStatDaily.count({ where: { slotKey: { startsWith: 'c:' } } })).toBe(0);

      // Redis hết hạn: báo cáo vẫn còn
      await app.redis.del(`ads:stats:${date}`);
      const stats = await createAdsService(app.prisma, app.redis).stats(date);
      expect(stats.slots.find((s) => s.slotKey === 'reader.top')).toMatchObject({ impressions: 120, clicks: 4 });
      expect(stats.unlocks).toEqual({ granted: 9, noFill: 1 });
    });

    it('API chuỗi theo ngày có lượt xem hôm nay', async () => {
      const res = await call('GET', '/admin/stats/daily?days=7');
      expect(res.statusCode).toBe(200);
      const days = res.json() as { date: string; views: number }[];
      expect(days).toHaveLength(7);
      expect(days.at(-1)?.date).toBe(vnDateKey());
      expect(days.at(-1)?.views).toBeGreaterThanOrEqual(10);
    });
  });

  describe('dọn mở khóa hết hạn', () => {
    it('xóa theo lô dòng hết hạn quá 24 giờ, giữ dòng còn hạn', async () => {
      const day = 86_400_000;
      await app.prisma.chapterUnlock.createMany({
        data: [
          ...[1, 2, 3].map((i) => ({ chapterId: chapterIds[0]!, anonId: `old-${run}-${i}`, provider: 'mock', expiresAt: new Date(Date.now() - 2 * day) })),
          { chapterId: chapterIds[0]!, anonId: `recent-${run}`, provider: 'mock', expiresAt: new Date(Date.now() - 3_600_000) },
          { chapterId: chapterIds[0]!, anonId: `live-${run}`, provider: 'mock', expiresAt: new Date(Date.now() + day) },
        ],
      });
      expect(await cleanupExpiredUnlocks(app, 24, 2)).toBeGreaterThanOrEqual(3);
      const left = await app.prisma.chapterUnlock.findMany({ where: { chapterId: chapterIds[0] }, select: { anonId: true } });
      expect(left.map((u) => u.anonId).sort()).toEqual([`live-${run}`, `recent-${run}`]);
    });
  });

  describe('lịch sử đọc theo id chương', () => {
    it('sắp xếp lại vẫn trỏ đúng chương; xóa chương thì về null thay vì lỗi', async () => {
      const user = await app.prisma.user.findUniqueOrThrow({ where: { email: 'docgia@demo.local' } });
      await app.prisma.readingHistory.upsert({
        where: { userId_storyId: { userId: user.id, storyId } },
        create: { userId: user.id, storyId, chapterId: chapterIds[2] },
        update: { chapterId: chapterIds[2] },
      });
      await call('DELETE', `/admin/chapters/${chapterIds[2]}`);
      const h = await app.prisma.readingHistory.findUniqueOrThrow({ where: { userId_storyId: { userId: user.id, storyId } } });
      expect(h.chapterId).toBeNull();
    });
  });

  describe('lưu file', () => {
    it('S3 thiếu cấu hình thì báo lỗi ngay lúc khởi động', () => {
      const env = loadEnv({ ...process.env, COOKIE_SECRET: 'x'.repeat(40), DATABASE_URL: 'postgres://x', REDIS_URL: 'redis://x', STORAGE_DRIVER: 's3' });
      expect(() => createStorage(env)).toThrow(/S3_BUCKET/);
    });
  });
});
