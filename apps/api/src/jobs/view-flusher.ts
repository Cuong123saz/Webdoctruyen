import type { FastifyInstance } from 'fastify';
import { VIEW_HASH_CHAPTER, VIEW_HASH_STORY } from '../modules/chapters/service.ts';

/**
 * Gom lượt đọc từ Redis về PostgreSQL theo lô, thay vì UPDATE mỗi lượt đọc.
 * RENAME là thao tác nguyên tử: lượt đọc mới trong lúc flush rơi vào hash mới, không mất.
 * Giai đoạn 3 chuyển sang BullMQ repeatable job khi có nhiều instance API.
 */
export async function flushViews(app: FastifyInstance): Promise<number> {
  let updated = 0;
  for (const [hash, model] of [
    [VIEW_HASH_CHAPTER, 'chapter'],
    [VIEW_HASH_STORY, 'story'],
  ] as const) {
    const tmp = `${hash}:flushing:${Date.now()}`;
    try {
      await app.redis.rename(hash, tmp);
    } catch {
      continue; // hash chưa tồn tại: không có lượt đọc mới
    }
    const counts = await app.redis.hgetall(tmp);
    for (const [id, value] of Object.entries(counts)) {
      const increment = BigInt(value);
      if (model === 'chapter') {
        await app.prisma.chapter.updateMany({ where: { id }, data: { viewCount: { increment } } });
      } else {
        await app.prisma.story.updateMany({ where: { id }, data: { viewCount: { increment } } });
      }
      updated++;
    }
    await app.redis.del(tmp);
  }
  return updated;
}

export function startViewFlusher(app: FastifyInstance, intervalMs = 60_000): void {
  const timer = setInterval(() => {
    flushViews(app).catch((err: unknown) => app.log.error({ err }, 'flush views failed'));
  }, intervalMs);
  timer.unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
    await flushViews(app);
  });
}
