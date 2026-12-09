import type { FastifyInstance } from 'fastify';
import { statsKey } from '../modules/ads/service.ts';
import { vnDateKey } from '../lib/time.ts';

/**
 * Chép bộ đếm quảng cáo của một ngày từ Redis sang AdStatDaily / UnlockStatDaily.
 * Redis giữ tổng lũy kế trong ngày nên ghi đè (SET), không cộng dồn: chạy lại bao nhiêu lần cũng đúng.
 */
export async function rollupAdStats(app: FastifyInstance, date: string): Promise<number> {
  const raw = await app.redis.hgetall(statsKey(date));
  const perSlot = new Map<string, { impressions: number; clicks: number }>();
  let granted = 0;
  let noFill = 0;
  for (const [field, value] of Object.entries(raw)) {
    const n = Number(value);
    if (field === 'unlock:granted') granted = n;
    else if (field === 'unlock:no_fill') noFill = n;
    else {
      const idx = field.lastIndexOf(':');
      const slotKey = field.slice(0, idx);
      const type = field.slice(idx + 1);
      const row = perSlot.get(slotKey) ?? { impressions: 0, clicks: 0 };
      if (type === 'impression') row.impressions = n;
      else if (type === 'click') row.clicks = n;
      perSlot.set(slotKey, row);
    }
  }
  if (perSlot.size === 0 && granted === 0 && noFill === 0) return 0;

  const day = new Date(`${date}T00:00:00Z`);
  await app.prisma.$transaction([
    ...[...perSlot].map(([slotKey, v]) =>
      app.prisma.adStatDaily.upsert({
        where: { date_slotKey: { date: day, slotKey } },
        create: { date: day, slotKey, ...v },
        update: v,
      }),
    ),
    app.prisma.unlockStatDaily.upsert({ where: { date: day }, create: { date: day, granted, noFill }, update: { granted, noFill } }),
  ]);
  return perSlot.size;
}

/** Hôm nay và hôm qua (để chốt số cuối ngày hôm qua sau nửa đêm). */
export async function rollupRecentAdStats(app: FastifyInstance): Promise<void> {
  const now = Date.now();
  for (const d of [vnDateKey(new Date(now - 86_400_000)), vnDateKey(new Date(now))]) await rollupAdStats(app, d);
}
