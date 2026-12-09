import { randomUUID } from 'node:crypto';
import type { ChapterView } from '@doc-truyen/shared';
import type { PrismaClient } from '@doc-truyen/db';
import type { Redis } from 'ioredis';
import type { Env } from '../../config/env.ts';
import { AppError } from '../../lib/errors.ts';
import type { CaptchaVerifier } from '../../lib/turnstile.ts';
import { vnDateKey } from '../../lib/time.ts';
import type { Viewer } from '../../plugins/viewer.ts';
import type { AdsService } from '../ads/service.ts';
import { pageUnlockKey, type ChaptersService } from '../chapters/service.ts';
import type { UnlockSettingsStore } from './settings.ts';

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
const ipRateKey = (ip: string, hour: number): string => `unlock:rl:ip:${ip}:${hour}`;
const dayKey = (viewer: Viewer, day: string): string => `unlock:day:${viewer.user?.id ?? viewer.anonId}:${day}`;
const ipDayKey = (ip: string, day: string): string => `unlock:day:ip:${ip}:${day}`;
/** no_fill đếm theo cả người xem lẫn IP: đổi cookie không lấy được hạn mức mới. */
const noFillKeys = (viewer: Viewer, ip: string, day: string): string[] => [
  `unlock:nofill:${viewer.user?.id ?? viewer.anonId}:${day}`,
  `unlock:nofill:ip:${ip}:${day}`,
];

interface Deps {
  prisma: PrismaClient;
  redis: Redis;
  env: Pick<
    Env,
    | 'UNLOCK_TTL_HOURS'
    | 'UNLOCK_MIN_AD_SECONDS'
    | 'UNLOCK_MAX_PER_HOUR'
    | 'UNLOCK_MAX_PER_HOUR_PER_IP'
    | 'UNLOCK_MAX_PER_DAY'
    | 'UNLOCK_NO_FILL_TTL_HOURS'
    | 'UNLOCK_ALLOWED_PROVIDERS'
  >;
  chapters: ChaptersService;
  ads: AdsService;
  settings: UnlockSettingsStore;
  /** Có thì mọi phiên mở khóa phải kèm captcha hợp lệ (xác minh phía server). */
  captcha?: CaptchaVerifier | null;
  now?: () => number;
}

/**
 * Luồng mở khóa chương bằng quảng cáo có thưởng:
 * 1. Tạo phiên (server ghi lại thời điểm bắt đầu).
 * 2. Trình duyệt hiển thị quảng cáo.
 * 3. Hoàn tất phiên: server kiểm tra phiên còn hạn, đúng người, đủ thời gian rồi mới ghi ChapterUnlock.
 *
 * GIỚI HẠN ĐÃ BIẾT: Google Publisher Tag (quảng cáo có thưởng trên web) KHÔNG có
 * server-side verification như AdMob. Sự kiện "đã thưởng" chỉ tồn tại trong trình duyệt,
 * nên server không thể chứng minh quảng cáo đã thật sự chạy. Ta chỉ làm cho gian lận đắt
 * và chậm: captcha xác minh phía server (Turnstile), phiên dùng 1 lần gắn với cookie,
 * thời gian tối thiểu, hạn mức theo giờ/ngày cho cả người xem lẫn IP.
 */
export function createUnlockService(deps: Deps) {
  const now = deps.now ?? Date.now;
  const allowedProviders = new Set(deps.env.UNLOCK_ALLOWED_PROVIDERS.split(',').map((p) => p.trim()).filter(Boolean));

  /** INCR + EXPIRE nguyên tử, trả về giá trị sau khi tăng. */
  async function bump(key: string, ttlSeconds: number): Promise<number> {
    const res = await deps.redis.multi().incr(key).expire(key, ttlSeconds).exec();
    return Number(res?.[0]?.[1] ?? 0);
  }

  return {
    async start(storySlug: string, chapterNumber: number, viewer: Viewer, ip: string, captchaToken?: string) {
      const chapter = await deps.chapters.loadChapter(storySlug, chapterNumber);
      if (!deps.chapters.isLocked(chapter)) {
        throw new AppError(409, 'CHAPTER_NOT_LOCKED', 'Chương này đang miễn phí, không cần mở khóa');
      }

      // Rate limit TRƯỚC captcha: request rác không làm ta gọi Cloudflare vô hạn.
      const hour = Math.floor(now() / 3_600_000);
      const day = vnDateKey(new Date(now()));
      const [perViewer, perIp, perViewerDay, perIpDay] = await Promise.all([
        bump(rateKey(viewer, hour), 3600),
        bump(ipRateKey(ip, hour), 3600),
        bump(dayKey(viewer, day), 86_400),
        bump(ipDayKey(ip, day), 86_400),
      ]);
      if (perViewer > deps.env.UNLOCK_MAX_PER_HOUR || perIp > deps.env.UNLOCK_MAX_PER_HOUR_PER_IP) {
        throw new AppError(429, 'UNLOCK_RATE_LIMITED', 'Bạn đã mở khóa quá nhiều chương trong một giờ, vui lòng thử lại sau');
      }
      // IP được trần rộng hơn (x10) vì nhiều người có thể chung một IP
      if (perViewerDay > deps.env.UNLOCK_MAX_PER_DAY || perIpDay > deps.env.UNLOCK_MAX_PER_DAY * 10) {
        throw new AppError(429, 'UNLOCK_DAILY_LIMIT', 'Bạn đã mở khóa quá nhiều chương hôm nay, vui lòng quay lại vào ngày mai');
      }

      if (deps.captcha) {
        if (!captchaToken) throw new AppError(400, 'CAPTCHA_REQUIRED', 'Vui lòng xác minh bạn không phải robot');
        if (!(await deps.captcha(captchaToken, ip))) {
          throw new AppError(403, 'CAPTCHA_FAILED', 'Xác minh không thành công, vui lòng thử lại');
        }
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
      ip: string,
    ): Promise<ChapterView> {
      if (!allowedProviders.has(provider)) {
        throw new AppError(400, 'PROVIDER_NOT_ALLOWED', 'Nguồn quảng cáo không hợp lệ');
      }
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

      // no_fill do trình duyệt tự báo, server không kiểm chứng được: giới hạn số lần/ngày và cho hạn ngắn.
      // Hết hạn mức thì người đọc phải chờ có quảng cáo, không mở miễn phí mãi được.
      if (result === 'no_fill') {
        const { noFillPerDay } = await deps.settings.read();
        const day = vnDateKey(new Date(now()));
        const counts = await Promise.all(noFillKeys(viewer, ip, day).map((k) => bump(k, 86_400)));
        // IP được hạn mức rộng hơn (x10) vì nhiều người có thể chung một IP
        if (counts[0]! > noFillPerDay || counts[1]! > noFillPerDay * 10) {
          throw new AppError(429, 'NO_FILL_LIMIT', 'Hiện chưa có quảng cáo để mở khóa. Vui lòng thử lại sau ít phút.');
        }
      }
      await deps.ads.recordUnlock(result);

      if (deps.chapters.unlockMode === 'page') {
        // Không lưu quyền đọc: nội dung chỉ đi kèm response này. Tải lại trang = khóa lại.
        // Dấu ngắn hạn chỉ để track-view tính được lượt xem của lần đọc này.
        const who = viewer.user?.id ?? viewer.anonId;
        await deps.redis.set(pageUnlockKey(session.chapterId, who), '1', 'EX', 1800);
        return deps.chapters.unlockedView(session.storySlug, session.chapterNumber, session.chapterId, null);
      }

      const ttlHours = result === 'no_fill' ? deps.env.UNLOCK_NO_FILL_TTL_HOURS : deps.env.UNLOCK_TTL_HOURS;
      const expiresAt = new Date(now() + ttlHours * 3_600_000);
      await deps.prisma.chapterUnlock.create({
        data: {
          chapterId: session.chapterId,
          anonId: viewer.anonId,
          userId: viewer.user?.id ?? null,
          provider: result === 'no_fill' ? `${provider}:no_fill` : provider,
          expiresAt,
        },
      });
      return deps.chapters.unlockedView(session.storySlug, session.chapterNumber, session.chapterId, expiresAt);
    },
  };
}
