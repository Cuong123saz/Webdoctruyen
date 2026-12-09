import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { ChapterView, ErrorResponse, StoryToc, TocQuery, TrackViewResult } from '@doc-truyen/shared';
import { createChaptersService } from './service.ts';

export const chaptersRoutes: FastifyPluginAsyncTypebox = async (app) => {
  const service = createChaptersService(app.prisma, app.redis, { unlockMode: app.config.UNLOCK_MODE });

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

  app.get(
    '/stories/:slug/chapters',
    {
      schema: {
        tags: ['chapters'],
        description: 'Mục lục chương, phân trang theo con trỏ: gửi ?after=<nextCursor> để lấy trang sau.',
        params: Type.Object({ slug: Type.String({ minLength: 1, maxLength: 200 }) }),
        querystring: TocQuery,
        response: { 200: StoryToc, 404: ErrorResponse },
      },
    },
    async (request) => service.toc(request.params.slug, request.query.after, request.query.limit),
  );

  app.post(
    '/stories/:slug/chapters/:number/track-view',
    {
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        tags: ['chapters'],
        description: 'Ghi nhận lượt xem chương, mỗi người xem một lần trong thời gian cooldown.',
        params: Type.Object({ slug: Type.String({ minLength: 1, maxLength: 200 }), number: Type.Integer({ minimum: 1 }) }),
        response: { 200: TrackViewResult, 404: ErrorResponse },
      },
    },
    async (request) =>
      service.trackView(request.params.slug, request.params.number, request.viewer, app.config.VIEW_COOLDOWN_SECONDS),
  );
};
