import type { PrismaClient } from '@doc-truyen/db';
import type { Redis } from 'ioredis';
import type { UnlockSettings } from '@doc-truyen/shared';

const CACHE_KEY = 'settings:unlock';
const NO_FILL_KEY = 'unlockNoFillPerDay';

/**
 * Cài đặt mở khóa chỉnh được trong CMS. Lưu ở SiteSetting, cache Redis 60 giây
 * để mỗi lượt mở khóa không phải chạm Postgres. Chưa cài thì dùng giá trị từ env.
 */
export function createUnlockSettings(prisma: PrismaClient, redis: Redis, defaults: { noFillPerDay: number }) {
  async function read(): Promise<UnlockSettings> {
    const cached = await redis.get(CACHE_KEY);
    if (cached) return JSON.parse(cached) as UnlockSettings;
    const row = await prisma.siteSetting.findUnique({ where: { key: NO_FILL_KEY } });
    const parsed = row ? Number.parseInt(row.value, 10) : Number.NaN;
    const value: UnlockSettings = { noFillPerDay: Number.isInteger(parsed) && parsed >= 0 ? parsed : defaults.noFillPerDay };
    await redis.set(CACHE_KEY, JSON.stringify(value), 'EX', 60);
    return value;
  }

  async function update(input: UnlockSettings): Promise<UnlockSettings> {
    const value = String(input.noFillPerDay);
    await prisma.siteSetting.upsert({ where: { key: NO_FILL_KEY }, update: { value }, create: { key: NO_FILL_KEY, value } });
    await redis.del(CACHE_KEY);
    return read();
  }

  return { read, update };
}

export type UnlockSettingsStore = ReturnType<typeof createUnlockSettings>;
