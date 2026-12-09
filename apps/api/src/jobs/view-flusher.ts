import type { FastifyInstance } from 'fastify';
import { VIEW_HASH_CHAPTER } from '../modules/chapters/service.ts';
import { vnDateKey } from '../lib/time.ts';

const FLUSHING_PREFIX = `${VIEW_HASH_CHAPTER}:flushing:`;

/**
 * Gom lượt xem chương từ Redis xuống Postgres theo lô.
 *
 * - RENAME là nguyên tử: lượt xem mới trong lúc flush rơi vào hash mới, không mất, không đếm hai lần.
 * - Một transaction, 3 câu SQL cho cả lô (không UPDATE từng dòng):
 *   cộng Chapter.viewCount, cộng Story.viewCount (tổng theo truyện), upsert ChapterViewDaily.
 * - Lỗi giữa chừng: trả số về hash chính. Process chết giữa chừng: lần chạy sau xử lý nốt hash :flushing: còn sót.
 *
 * Ngày thống kê = ngày lúc flush (giờ VN). Flush mỗi phút nên lệch tối đa 1 phút quanh nửa đêm.
 */
export async function flushViews(app: FastifyInstance): Promise<number> {
  const { redis } = app;
  const pending = await scanKeys(app, `${FLUSHING_PREFIX}*`);
  const tmp = `${FLUSHING_PREFIX}${Date.now()}:${process.pid}`;
  try {
    await redis.rename(VIEW_HASH_CHAPTER, tmp);
    pending.push(tmp);
  } catch {
    // hash chưa tồn tại: không có lượt xem mới
  }

  let flushed = 0;
  for (const key of pending) {
    const raw = await redis.hgetall(key);
    const ids = Object.keys(raw);
    if (ids.length === 0) {
      await redis.del(key);
      continue;
    }
    const counts = ids.map((id) => Number(raw[id]));
    const date = vnDateKey();
    try {
      await app.prisma.$transaction([
        app.prisma.$executeRaw`
          UPDATE "Chapter" AS c SET "viewCount" = c."viewCount" + v.n
          FROM unnest(${ids}::text[], ${counts}::int[]) AS v(id, n)
          WHERE c.id = v.id`,
        app.prisma.$executeRaw`
          UPDATE "Story" AS s SET "viewCount" = s."viewCount" + t.n
          FROM (
            SELECT c."storyId" AS id, SUM(v.n)::bigint AS n
            FROM unnest(${ids}::text[], ${counts}::int[]) AS v(id, n)
            JOIN "Chapter" c ON c.id = v.id
            GROUP BY c."storyId"
          ) AS t
          WHERE s.id = t.id`,
        app.prisma.$executeRaw`
          INSERT INTO "ChapterViewDaily" ("date", "chapterId", "storyId", "views")
          SELECT ${date}::date, c.id, c."storyId", v.n
          FROM unnest(${ids}::text[], ${counts}::int[]) AS v(id, n)
          JOIN "Chapter" c ON c.id = v.id
          ON CONFLICT ("chapterId", "date") DO UPDATE SET "views" = "ChapterViewDaily"."views" + EXCLUDED."views"`,
      ]);
      await redis.del(key);
      flushed += ids.length;
    } catch (err) {
      // Trả lượt xem về hash chính để lần sau flush lại, không mất số liệu.
      const multi = redis.multi();
      for (const id of ids) multi.hincrby(VIEW_HASH_CHAPTER, id, Number(raw[id]));
      await multi.del(key).exec();
      throw err;
    }
  }
  return flushed;
}

async function scanKeys(app: FastifyInstance, pattern: string): Promise<string[]> {
  const keys: string[] = [];
  let cursor = '0';
  do {
    const [next, batch] = await app.redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
    cursor = next;
    keys.push(...batch);
  } while (cursor !== '0');
  return keys;
}
