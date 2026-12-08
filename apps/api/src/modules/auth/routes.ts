import { verify } from 'argon2';
import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { ErrorResponse, LoginBody, Me } from '@doc-truyen/shared';
import { AppError } from '../../lib/errors.ts';

export const authRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.post(
    '/auth/login',
    {
      // Chặn dò mật khẩu: 10 lần mỗi phút mỗi IP.
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { tags: ['auth'], body: LoginBody, response: { 200: Me, 401: ErrorResponse } },
    },
    async (request, reply) => {
      const user = await app.prisma.user.findUnique({ where: { email: request.body.email.toLowerCase() } });
      // Cùng một thông báo cho sai email và sai mật khẩu, không để lộ email nào tồn tại.
      const ok = user ? await verify(user.passwordHash, request.body.password) : false;
      if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng');

      const me = { id: user.id, email: user.email, displayName: user.displayName, role: user.role };
      await app.createSession(reply, me);
      return me;
    },
  );

  app.post('/auth/logout', { schema: { tags: ['auth'], response: { 204: Type.Null() } } }, async (request, reply) => {
    await app.destroySession(request, reply);
    return reply.status(204).send(null);
  });

  app.get('/auth/me', { schema: { tags: ['auth'], response: { 200: Me, 401: ErrorResponse } } }, async (request) => {
    if (!request.viewer.user) throw new AppError(401, 'UNAUTHENTICATED', 'Bạn chưa đăng nhập');
    return request.viewer.user;
  });
};
