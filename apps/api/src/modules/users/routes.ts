import { hash } from 'argon2';
import { Type } from '@sinclair/typebox';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { AdminUser, CreateUserBody, ErrorResponse, UpdateUserRoleBody } from '@doc-truyen/shared';
import { AppError, notFound } from '../../lib/errors.ts';
import { actorOf } from '../admin/routes.ts';

const select = { id: true, email: true, displayName: true, role: true, createdAt: true, _count: { select: { stories: true } } } as const;
type Row = { id: string; email: string; displayName: string; role: AdminUser['role']; createdAt: Date; _count: { stories: number } };
const toDto = (u: Row): AdminUser => ({
  id: u.id,
  email: u.email,
  displayName: u.displayName,
  role: u.role,
  storyCount: u._count.stories,
  createdAt: u.createdAt.toISOString(),
});

const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse };

export const usersRoutes: FastifyPluginAsyncTypebox = async (app) => {
  app.addHook('preHandler', app.requirePermission('users:manage'));

  app.get(
    '/users',
    {
      schema: {
        tags: ['admin-users'],
        querystring: Type.Object({ role: Type.Optional(Type.String()), search: Type.Optional(Type.String({ maxLength: 100 })) }),
        response: { 200: Type.Array(AdminUser), ...errors },
      },
    },
    async (request) => {
      const { search } = request.query;
      const rows = await app.prisma.user.findMany({
        where: search ? { OR: [{ email: { contains: search, mode: 'insensitive' } }, { displayName: { contains: search, mode: 'insensitive' } }] } : {},
        orderBy: [{ role: 'asc' }, { createdAt: 'desc' }],
        take: 200,
        select,
      });
      return rows.map(toDto);
    },
  );

  app.post('/users', { schema: { tags: ['admin-users'], body: CreateUserBody, response: { 201: AdminUser, ...errors } } }, async (request, reply) => {
    const email = request.body.email.toLowerCase();
    if (await app.prisma.user.findUnique({ where: { email }, select: { id: true } })) throw new AppError(409, 'EMAIL_TAKEN', 'Email này đã tồn tại');
    const user = await app.prisma.user.create({
      data: { email, displayName: request.body.displayName.trim(), role: request.body.role, passwordHash: await hash(request.body.password) },
      select,
    });
    return reply.status(201).send(toDto(user));
  });

  app.patch(
    '/users/:id/role',
    { schema: { tags: ['admin-users'], params: Type.Object({ id: Type.String() }), body: UpdateUserRoleBody, response: { 200: AdminUser, ...errors } } },
    async (request) => {
      const actor = actorOf(request);
      const target = await app.prisma.user.findUnique({ where: { id: request.params.id }, select: { id: true, role: true } });
      if (!target) throw notFound('Người dùng');
      if (target.id === actor.id && request.body.role !== 'ADMIN') {
        throw new AppError(409, 'CANNOT_DEMOTE_SELF', 'Không thể tự hạ quyền của chính mình');
      }
      if (target.role === 'ADMIN' && request.body.role !== 'ADMIN') {
        const admins = await app.prisma.user.count({ where: { role: 'ADMIN' } });
        if (admins <= 1) throw new AppError(409, 'LAST_ADMIN', 'Phải còn ít nhất một quản trị viên');
      }
      const user = await app.prisma.user.update({ where: { id: target.id }, data: { role: request.body.role }, select });
      await app.invalidateUser(target.id); // vai trò mới có hiệu lực ngay ở request kế tiếp
      return toDto(user);
    },
  );
};
