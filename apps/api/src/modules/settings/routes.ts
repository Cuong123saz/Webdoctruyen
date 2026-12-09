import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { ErrorResponse, normalizeAdsenseClient, PublicSiteSettings, UnlockSettings, UpdateSiteSettingsBody } from '@doc-truyen/shared';
import { createUnlockSettings } from '../unlock/settings.ts';

const CACHE_KEY = 'settings:public:v2';
const GA_KEY = 'gaMeasurementId';
const ADSENSE_KEY = 'adsenseClientId';

/**
 * Cài đặt site. Analytics chỉ nhận Measurement ID dạng G-XXXX, AdSense chỉ nhận ca-pub-<16 số>
 * (validate bằng pattern); web tự sinh thẻ script. Không có ô dán script tùy ý: ô đó là cửa cho XSS lưu trữ.
 */
export const settingsRoutes: FastifyPluginAsyncTypebox = async (app) => {
  async function read(): Promise<PublicSiteSettings> {
    const cached = await app.redis.get(CACHE_KEY);
    if (cached) return JSON.parse(cached) as PublicSiteSettings;
    const rows = await app.prisma.siteSetting.findMany({ where: { key: { in: [GA_KEY, ADSENSE_KEY] } } });
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const value = { gaMeasurementId: map.get(GA_KEY) ?? null, adsenseClientId: map.get(ADSENSE_KEY) ?? null };
    await app.redis.set(CACHE_KEY, JSON.stringify(value), 'EX', 300);
    return value;
  }

  app.get('/site-settings', { schema: { tags: ['settings'], response: { 200: PublicSiteSettings } } }, () => read());

  app.put(
    '/admin/site-settings',
    {
      preHandler: app.requirePermission('settings:manage'),
      schema: { tags: ['settings'], body: UpdateSiteSettingsBody, response: { 200: PublicSiteSettings, 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse } },
    },
    async (request) => {
      const fields = [
        [GA_KEY, request.body.gaMeasurementId],
        // AdSense hiển thị "pub-…" còn thẻ script cần "ca-pub-…": nhận cả hai, lưu một dạng.
        [ADSENSE_KEY, request.body.adsenseClientId ? normalizeAdsenseClient(request.body.adsenseClientId) : request.body.adsenseClientId],
      ] as const;
      const ops = [];
      for (const [key, value] of fields) {
        if (value === undefined) continue; // không gửi = giữ nguyên
        ops.push(
          value === null
            ? app.prisma.siteSetting.deleteMany({ where: { key } })
            : app.prisma.siteSetting.upsert({ where: { key }, update: { value }, create: { key, value } }),
        );
      }
      await app.prisma.$transaction(ops);
      await app.redis.del(CACHE_KEY);
      return read();
    },
  );

  // Cài đặt mở khóa chỉ dành cho admin: không lộ hạn mức ra trang công khai.
  const unlockSettings = createUnlockSettings(app.prisma, app.redis, { noFillPerDay: app.config.UNLOCK_NO_FILL_PER_DAY });
  const adminOnly = { preHandler: app.requirePermission('settings:manage') };
  const adminErrors = { 401: ErrorResponse, 403: ErrorResponse };

  app.get('/admin/unlock-settings', { ...adminOnly, schema: { tags: ['settings'], response: { 200: UnlockSettings, ...adminErrors } } }, () =>
    unlockSettings.read(),
  );

  app.put(
    '/admin/unlock-settings',
    { ...adminOnly, schema: { tags: ['settings'], body: UnlockSettings, response: { 200: UnlockSettings, 400: ErrorResponse, ...adminErrors } } },
    (request) => unlockSettings.update(request.body),
  );
};
