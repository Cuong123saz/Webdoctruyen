import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { ChapterView, ErrorResponse } from '@doc-truyen/shared';
import { createChaptersService } from './service.ts';

export const chaptersRoutes: FastifyPluginAsyncTypebox = async (app) => {
  const service = createChaptersService(app.prisma, app.redis);

  app.get(
    '/stories/:slug/chapters/:number',
    {
      schema: {
        tags: ['chapters'],
        params: Type.Object({
          slug: Type.String({ minLength: 1, maxLength: 200 }),
          number: Type.Integer({ minimum: 1 }),
        }),
        response: { 200: ChapterView, 404: ErrorResponse },
      },
    },
    async (request, reply) => {
      // Nội dung phụ thuộc người xem (khóa/mở), không cho CDN hay trình duyệt cache chung.
      reply.header('Cache-Control', 'private, no-store');
      return service.view(request.params.slug, request.params.number, request.viewer);
    },
  );
};
