import type { FastifyInstance } from 'fastify';

/**
 * Xóa lượt mở khóa đã hết hạn quá `graceHours`, theo lô nhỏ để không khóa bảng lâu.
 * Không chỉ dựa vào WHERE expiresAt > now() lúc đọc: dòng chết vẫn nằm trong index và bảng,
 * làm index phình và mọi truy vấn kiểm tra mở khóa chậm dần.
 */
export async function cleanupExpiredUnlocks(app: FastifyInstance, graceHours = 24, batchSize = 5000): Promise<number> {
  const before = new Date(Date.now() - graceHours * 3_600_000);
  let total = 0;
  for (;;) {
    const deleted = await app.prisma.$executeRaw`
      DELETE FROM "ChapterUnlock" WHERE id IN (
        SELECT id FROM "ChapterUnlock" WHERE "expiresAt" < ${before} LIMIT ${batchSize}
      )`;
    total += deleted;
    if (deleted < batchSize) return total;
  }
}
