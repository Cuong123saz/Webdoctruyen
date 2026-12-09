import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { can, type Permission } from '@doc-truyen/shared';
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
  /** 'token' khi request dùng Authorization: Bearer */
  via: 'cookie' | 'token' | 'anonymous';
}

declare module 'fastify' {
  interface FastifyRequest {
    viewer: Viewer;
  }
  interface FastifyInstance {
    createSession(reply: FastifyReply, user: SessionUser): Promise<void>;
    destroySession(request: FastifyRequest, reply: FastifyReply): Promise<void>;
    requirePermission(permission: Permission): (request: FastifyRequest) => Promise<void>;
    invalidateUser(userId: string): Promise<void>;
  }
}

export const ANON_COOKIE = 'aid';
export const SESSION_COOKIE = 'sid';
const SESSION_TTL_SECONDS = 7 * 24 * 3600;
const ONE_YEAR_SECONDS = 365 * 24 * 3600;

const USER_CACHE_SECONDS = 60;
const TOKEN_TOUCH_INTERVAL_MS = 5 * 60_000;

const sessionKey = (sid: string): string => `sess:${sid}`;
const userKey = (id: string): string => `user:${id}`;

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/**
 * Gắn request.viewer cho mọi request.
 * Session đăng nhập lưu ở Redis, cookie chỉ chứa id ngẫu nhiên đã ký.
 */
export const viewerPlugin = fp(
  async (app) => {
    const secure = app.config.NODE_ENV === 'production';
    const cookieBase = { path: '/', httpOnly: true, sameSite: 'lax' as const, secure, signed: true };

    app.decorateRequest('viewer', null as unknown as Viewer);

    /** Đọc user từ DB (cache ngắn ở Redis) để đổi vai trò có hiệu lực ngay, không đợi session hết hạn. */
    async function loadUser(id: string): Promise<SessionUser | null> {
      const cached = await app.redis.get(userKey(id));
      if (cached) return JSON.parse(cached) as SessionUser;
      const row = await app.prisma.user.findUnique({ where: { id }, select: { id: true, email: true, displayName: true, role: true } });
      if (!row) return null;
      await app.redis.set(userKey(id), JSON.stringify(row), 'EX', USER_CACHE_SECONDS);
      return row;
    }

    async function userFromToken(token: string): Promise<SessionUser | null> {
      if (!token.startsWith('dt_') || token.length > 200) return null;
      const row = await app.prisma.apiToken.findUnique({
        where: { tokenHash: hashToken(token) },
        select: { id: true, userId: true, revokedAt: true, lastUsedAt: true },
      });
      if (!row || row.revokedAt) return null;
      if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > TOKEN_TOUCH_INTERVAL_MS) {
        await app.prisma.apiToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } });
      }
      return loadUser(row.userId);
    }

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
      let via: Viewer['via'] = 'anonymous';

      const auth = request.headers.authorization;
      if (auth?.startsWith('Bearer ')) {
        user = await userFromToken(auth.slice(7).trim());
        if (!user) throw new AppError(401, 'INVALID_TOKEN', 'Token API không hợp lệ hoặc đã bị thu hồi');
        via = 'token';
      } else {
        const rawSid = request.cookies[SESSION_COOKIE];
        if (rawSid) {
          const res = request.unsignCookie(rawSid);
          if (res.valid && res.value) {
            const userId = await app.redis.get(sessionKey(res.value));
            if (userId) user = await loadUser(userId);
            if (user) via = 'cookie';
          }
        }
      }
      request.viewer = { anonId, user, via };
    });

    app.decorate('createSession', async (reply: FastifyReply, user: SessionUser) => {
      const sid = randomBytes(32).toString('base64url');
      await app.redis.set(sessionKey(sid), user.id, 'EX', SESSION_TTL_SECONDS);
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

    app.decorate('requirePermission', (permission: Permission) => async (request: FastifyRequest) => {
      const user = request.viewer.user;
      if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập');
      if (!can(user.role, permission)) throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này');
    });

    app.decorate('invalidateUser', async (userId: string) => {
      await app.redis.del(userKey(userId));
    });
  },
  { name: 'viewer', dependencies: ['infra'] },
);
