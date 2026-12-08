import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { AdEventBody, PublicAdSlot } from '@doc-truyen/shared';
import { createAdsService } from './service.ts';

export const adsRoutes: FastifyPluginAsyncTypebox = async (app) => {
  const service = createAdsService(app.prisma, app.redis);

  app.get(
    '/ads/slots',
    { schema: { tags: ['ads'], response: { 200: Type.Array(PublicAdSlot) } } },
    async () => service.publicSlots(),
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
