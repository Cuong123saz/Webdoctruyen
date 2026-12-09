import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { AD_SLOT_KEY_PATTERN, AdEventBody, ErrorResponse, PublicAdSlot } from '@doc-truyen/shared';
import { createAdsService } from './service.ts';

export const adsRoutes: FastifyPluginAsyncTypebox = async (app) => {
  const service = createAdsService(app.prisma, app.redis);

  app.get(
    '/ads/slots',
    { schema: { tags: ['ads'], response: { 200: Type.Array(PublicAdSlot) } } },
    async () => service.publicSlots(),
  );

  app.get(
    '/ads/click/:slotKey',
    {
      // Cố ý không rate-limit: người đọc bấm quảng cáo không được thấy lỗi 429. Chống bơm số bằng dedupe theo IP trong service.
      schema: {
        tags: ['ads'],
        description: 'Đếm click rồi 302 tới link đích lưu trong DB. Không nhận URL từ query nên không thành open redirect.',
        params: Type.Object({ slotKey: Type.String({ pattern: AD_SLOT_KEY_PATTERN, maxLength: 64 }) }),
        response: { 404: ErrorResponse },
      },
    },
    async (request, reply) => {
      const target = await service.clickTarget(request.params.slotKey, request.ip);
      reply.header('cache-control', 'no-store');
      if (!target) return reply.status(404).send({ statusCode: 404, code: 'AD_NOT_FOUND', message: 'Quảng cáo không còn hoạt động' });
      return reply.redirect(target, 302);
    },
  );

  app.post(
    '/ads/events',
    {
      config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
      schema: { tags: ['ads'], body: AdEventBody, response: { 204: Type.Null() } },
    },
    async (request, reply) => {
      await service.recordEvent(request.body.slotKey, request.body.type);
      return reply.status(204).send(null);
    },
  );
};
