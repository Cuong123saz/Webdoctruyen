import { randomUUID } from 'node:crypto';
import type { ChapterView } from '@doc-truyen/shared';
import type { PrismaClient } from '@doc-truyen/db';
import type { Redis } from 'ioredis';
import type { Env } from '../../config/env.ts';
import { AppError } from '../../lib/errors.ts';
import type { Viewer } from '../../plugins/viewer.ts';
import type { AdsService } from '../ads/service.ts';
import type { ChaptersService } from '../chapters/service.ts';

const SESSION_TTL_SECONDS = 300;
/** Cho phép lệch đồng hồ/mạng nhỏ giữa lúc quảng cáo kết thúc và lúc request tới server. */
const CLOCK_TOLERANCE_MS = 750;

interface StoredSession {
  storySlug: string;
  chapterNumber: number;
  chapterId: string;
  anonId: string;
  userId: string | null;
  createdAt: number;
}

const sessionKey = (id: string): string => `unlock:sess:${id}`;
const rateKey = (viewer: Viewer, hour: number): string => `unlock:rl:${viewer.user?.id ?? viewer.anonId}:${hour}`;

interface Deps {
  prisma: PrismaClient;
  redis: Redis;
  env: Pick<Env, 'UNLOCK_TTL_HOURS' | 'UNLOCK_MIN_AD_SECONDS' | 'UNLOCK_MAX_PER_HOUR'>;
  chapters: ChaptersService;
  ads: AdsService;
  now?: () => number;
}

/**
 * Luồng mở khóa chương bằng quảng cáo có thưởng:
 * 1. Tạo phiên (server ghi lại thời điểm bắt đầu).
 * 2. Trình duyệt hiển thị quảng cáo.
 * 3. Hoàn tất phiên: server kiểm tra phiên còn hạn, đúng người, đủ thời gian rồi mới ghi ChapterUnlock.
 * Sự kiện thưởng trên web xảy ra ở trình duyệt nên không chống gian lận tuyệt đối được;
 * rate limit và thời gian tối thiểu giới hạn thiệt hại.
 */
export function createUnlockService(deps: Deps) {
  const now = deps.now ?? Date.now;

  return {
    async start(storySlug: string, chapterNumber: number, viewer: Viewer) {
      const chapter = await deps.chapters.loadChapter(storySlug, chapterNumber);
      if (!deps.chapters.isLocked(chapter)) {
        throw new AppError(409, 'CHAPTER_NOT_LOCKED', 'Chương này đang miễn phí, không cần mở khóa');
      }

      const hour = Math.floor(now() / 3_600_000);
      const rk = rateKey(viewer, hour);
      const [[, count] = [null, 0]] = (await deps.redis.multi().incr(rk).expire(rk, 3600).exec()) ?? [];
      if (Number(count) > deps.env.UNLOCK_MAX_PER_HOUR) {
        throw new AppError(429, 'UNLOCK_RATE_LIMITED', 'Bạn đã mở khóa quá nhiều chương trong một giờ, vui lòng thử lại sau');
      }

      const id = randomUUID();
      const session: StoredSession = {
        storySlug,
        chapterNumber,
        chapterId: chapter.chapterId,
        anonId: viewer.anonId,
        userId: viewer.user?.id ?? null,
        createdAt: now(),
      };
      await deps.redis.set(sessionKey(id), JSON.stringify(session), 'EX', SESSION_TTL_SECONDS);
      return { sessionId: id, minSeconds: deps.env.UNLOCK_MIN_AD_SECONDS, expiresInSeconds: SESSION_TTL_SECONDS };
    },

    async complete(
      sessionId: string,
      result: 'granted' | 'no_fill',
      provider: string,
      viewer: Viewer,
    ): Promise<ChapterView> {
      // GETDEL: mỗi phiên chỉ dùng được một lần, kể cả khi hai request tới cùng lúc.
      const raw = await deps.redis.getdel(sessionKey(sessionId));
      if (!raw) throw new AppError(410, 'UNLOCK_SESSION_EXPIRED', 'Phiên mở khóa đã hết hạn, vui lòng thử lại');
      const session = JSON.parse(raw) as StoredSession;

      const sameViewer = session.anonId === viewer.anonId || (session.userId !== null && session.userId === viewer.user?.id);
      if (!sameViewer) throw new AppError(403, 'UNLOCK_SESSION_MISMATCH', 'Phiên mở khóa không thuộc về bạn');

      const elapsedMs = now() - session.createdAt;
      if (result === 'granted' && elapsedMs + CLOCK_TOLERANCE_MS < deps.env.UNLOCK_MIN_AD_SECONDS * 1000) {
        throw new AppError(400, 'AD_NOT_FINISHED', 'Quảng cáo chưa xem xong');
      }

      await deps.prisma.chapterUnlock.create({
        data: {
          chapterId: session.chapterId,
          anonId: viewer.anonId,
          userId: viewer.user?.id ?? null,
          provider,
          expiresAt: new Date(now() + deps.env.UNLOCK_TTL_HOURS * 3_600_000),
        },
      });
      await deps.ads.recordUnlock(result);

      return deps.chapters.view(session.storySlug, session.chapterNumber, viewer);
    },
  };
}
