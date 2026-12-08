import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { ErrorResponse, StoryDetail, StorySummary } from '@doc-truyen/shared';
import { createStoriesService } from './service.ts';

export const storiesRoutes: FastifyPluginAsyncTypebox = async (app) => {
  const service = createStoriesService(app.prisma);

  app.get(
    '/stories',
    {
      schema: {
        tags: ['stories'],
        querystring: Type.Object({
          sort: Type.Union([Type.Literal('latest'), Type.Literal('popular')], { default: 'latest' }),
          limit: Type.Integer({ minimum: 1, maximum: 50, default: 20 }),
        }),
        response: { 200: Type.Array(StorySummary) },
      },
    },
    async (request) => service.list(request.query.sort, request.query.limit),
  );

  app.get(
    '/stories/:slug',
    {
      schema: {
        tags: ['stories'],
        params: Type.Object({ slug: Type.String({ minLength: 1, maxLength: 200 }) }),
        response: { 200: StoryDetail, 404: ErrorResponse },
      },
    },
    async (request) => service.detail(request.params.slug),
  );
};
