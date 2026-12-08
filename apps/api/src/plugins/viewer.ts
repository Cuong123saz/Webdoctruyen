import { randomBytes, randomUUID } from 'node:crypto';
import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../lib/errors.ts';

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  role: 'ADMIN' | 'EDITOR' | 'AUTHOR' | 'READER';
}

export interface Viewer {
  /** Định danh ẩn danh lưu trong cookie, dùng cho mở khóa khi chưa đăng nhập. */
  anonId: string;
  user: SessionUser | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    viewer: Viewer;
  }
  interface FastifyInstance {
    createSession(reply: FastifyReply, user: SessionUser): Promise<void>;
    destroySession(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    requireRole(...roles: SessionUser['role'][]): (request: FastifyRequest) => Promise<void>;
  }
}

export const ANON_COOKIE = 'aid';
export const SESSION_COOKIE = 'sid';
const SESSION_TTL_SECONDS = 7 * 24 * 3600;
const ONE_YEAR_SECONDS = 365 * 24 * 3600;

const sessionKey = (sid: string): string => `sess:${sid}`;

/**
 * Gắn request.viewer cho mọi request.
 * Session đăng nhập lưu ở Redis, cookie chỉ chứa id ngẫu nhiên đã ký.
 */
export const viewerPlugin = fp(
  async (app) => {
    const secure = app.config.NODE_ENV === 'production';
    const cookieBase = { path: '/', httpOnly: true, sameSite: 'lax' as const, secure, signed: true };

    app.decorateRequest('viewer', null as unknown as Viewer);

    app.addHook('onRequest', async (request, reply) => {
      let anonId: string | null = null;
      const rawAnon = request.cookies[ANON_COOKIE];
      if (rawAnon) {
        const res = request.unsignCookie(rawAnon);
        if (res.valid && res.value) anonId = res.value;
      }
      if (!anonId) {
        anonId = randomUUID();
        reply.setCookie(ANON_COOKIE, anonId, { ...cookieBase, maxAge: ONE_YEAR_SECONDS });
      }

      let user: SessionUser | null = null;
      const rawSid = request.cookies[SESSION_COOKIE];
      if (rawSid) {
        const res = request.unsignCookie(rawSid);
        if (res.valid && res.value) {
          const stored = await app.redis.get(sessionKey(res.value));
          if (stored) user = JSON.parse(stored) as SessionUser;
        }
      }
      request.viewer = { anonId, user };
    });

    app.decorate('createSession', async (reply: FastifyReply, user: SessionUser) => {
      const sid = randomBytes(32).toString('base64url');
      await app.redis.set(sessionKey(sid), JSON.stringify(user), 'EX', SESSION_TTL_SECONDS);
      reply.setCookie(SESSION_COOKIE, sid, { ...cookieBase, maxAge: SESSION_TTL_SECONDS });
    });

    app.decorate('destroySession', async (request: FastifyRequest, reply: FastifyReply) => {
      const rawSid = request.cookies[SESSION_COOKIE];
      if (rawSid) {
        const res = request.unsignCookie(rawSid);
        if (res.valid && res.value) await app.redis.del(sessionKey(res.value));
      }
      reply.clearCookie(SESSION_COOKIE, { path: '/' });
    });

    app.decorate('requireRole', (...roles: SessionUser['role'][]) => async (request: FastifyRequest) => {
      const user = request.viewer.user;
      if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập');
      if (!roles.includes(user.role)) throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này');
    });
  },
  { name: 'viewer', dependencies: ['infra'] },
);
