import { randomBytes } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { ApiTokenInfo, CreateApiTokenBody, CreatedApiToken, ErrorResponse } from '@doc-truyen/shared';
import { AppError, notFound } from '../../lib/errors.ts';
import { hashToken } from '../../plugins/viewer.ts';
import { actorOf } from '../admin/routes.ts';

const MAX_ACTIVE_TOKENS = 10;
const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse };

const toDto = (t: { id: string; name: string; prefix: string; lastUsedAt: Date | null; createdAt: Date }) => ({
  id: t.id,
  name: t.name,
  prefix: t.prefix,
  lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
  createdAt: t.createdAt.toISOString(),
});

/**
 * Token API cá nhân. Token mang đúng vai trò và quyền của người tạo,
 * đổi vai trò hay thu hồi token có hiệu lực ngay. Chỉ lưu hash.
 */
export const tokensRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.addHook('preHandler', app.requirePermission('tokens:manage-own'));

  app.addHook('preHandler', async (request) => {
    // Không cho dùng token để tạo token mới: một token lộ không được tự nhân bản.
    if (request.viewer.via === 'token') throw new AppError(403, 'TOKEN_NOT_ALLOWED', 'Hãy đăng nhập bằng tài khoản để quản lý token');
  });

  app.get('/tokens', { schema: { tags: ['tokens'], response: { 200: Type.Array(ApiTokenInfo), ...errors } } }, async (request) => {
    const rows = await app.prisma.apiToken.findMany({
      where: { userId: actorOf(request).id, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toDto);
  });

  app.post('/tokens', { schema: { tags: ['tokens'], body: CreateApiTokenBody, response: { 201: CreatedApiToken, ...errors } } }, async (request, reply) => {
    const actor = actorOf(request);
    const active = await app.prisma.apiToken.count({ where: { userId: actor.id, revokedAt: null } });
    if (active >= MAX_ACTIVE_TOKENS) throw new AppError(409, 'TOO_MANY_TOKENS', `Tối đa ${MAX_ACTIVE_TOKENS} token đang hoạt động`);
    const token = `dt_${randomBytes(32).toString('base64url')}`;
    const row = await app.prisma.apiToken.create({
      data: { name: request.body.name.trim(), prefix: token.slice(0, 10), tokenHash: hashToken(token), userId: actor.id },
    });
    return reply.status(201).send({ ...toDto(row), token });
  });

  app.delete(
    '/tokens/:id',
    { schema: { tags: ['tokens'], params: Type.Object({ id: Type.String() }), response: { 204: Type.Null(), ...errors } } },
    async (request, reply) => {
      const res = await app.prisma.apiToken.updateMany({
        where: { id: request.params.id, userId: actorOf(request).id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (res.count === 0) throw notFound('Token');
      return reply.status(204).send(null);
    },
  );
};
