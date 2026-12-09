import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { ErrorResponse, PublicSiteSettings, UnlockSettings, UpdateSiteSettingsBody } from '@doc-truyen/shared';
import { createUnlockSettings } from '../unlock/settings.ts';

const CACHE_KEY = 'settings:public';
const GA_KEY = 'gaMeasurementId';

/**
 * Cài đặt site. Analytics chỉ nhận Measurement ID dạng G-XXXX (validate bằng pattern),
 * web tự sinh thẻ gtag. Không có ô dán script tùy ý: ô đó là cửa cho XSS lưu trữ.
 */
export const settingsRoutes: FastifyPluginAsyncTypebox = async (app) => {
  async function read(): Promise<PublicSiteSettings> {
    const cached = await app.redis.get(CACHE_KEY);
    if (cached) return JSON.parse(cached) as PublicSiteSettings;
    const rows = await app.prisma.siteSetting.findMany({ where: { key: { in: [GA_KEY] } } });
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const value = { gaMeasurementId: map.get(GA_KEY) ?? null };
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
      const id = request.body.gaMeasurementId;
      if (id === null) {
        await app.prisma.siteSetting.deleteMany({ where: { key: GA_KEY } });
      } else {
        await app.prisma.siteSetting.upsert({ where: { key: GA_KEY }, update: { value: id }, create: { key: GA_KEY, value: id } });
      }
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
