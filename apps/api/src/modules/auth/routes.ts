import { hash, verify } from 'argon2';
import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { ErrorResponse, LoginBody, Me, RegisterBody } from '@doc-truyen/shared';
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

  app.post(
    '/auth/register',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: { tags: ['auth'], description: 'Đăng ký tài khoản độc giả (vai trò READER).', body: RegisterBody, response: { 201: Me, 409: ErrorResponse } },
    },
    async (request, reply) => {
      const email = request.body.email.toLowerCase();
      if (await app.prisma.user.findUnique({ where: { email }, select: { id: true } })) {
        throw new AppError(409, 'EMAIL_TAKEN', 'Email này đã được đăng ký');
      }
      // Vai trò luôn là READER: đăng ký công khai không bao giờ tự cấp quyền quản trị.
      const user = await app.prisma.user.create({
        data: { email, displayName: request.body.displayName.trim(), role: 'READER', passwordHash: await hash(request.body.password) },
        select: { id: true, email: true, displayName: true, role: true },
      });
      await app.createSession(reply, user);
      return reply.status(201).send(user);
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
