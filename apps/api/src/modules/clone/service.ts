import { createHash } from 'node:crypto';
import { Queue, Worker, type Job } from 'bullmq';
import type { Redis } from 'ioredis';
import { closeRedis, createBullConnection } from '../../lib/redis.ts';
import type { FastifyInstance } from 'fastify';
import type { CloneAccepted, CloneJob } from '@doc-truyen/shared';
import { AppError } from '../../lib/errors.ts';
import { safeFetchHtml } from '../../lib/safe-fetch.ts';
import type { SessionUser } from '../../plugins/viewer.ts';
import type { AdminService } from '../admin/service.ts';
import { extractChapter, extractStory } from './extract.ts';

export const CLONE_QUEUE = 'clone-story';
const BATCH_SIZE = 20;

interface CloneJobData {
  url: string;
  maxChapters: number;
  userId: string;
}

interface CloneProgress {
  done: number;
  total: number;
  storyId: string | null;
}

/** Chuẩn hóa URL để cùng một truyện không bị clone hai lần vì khác dấu "/" hay "#". */
export function normalizeUrl(raw: string): string {
  const u = new URL(raw);
  u.hash = '';
  u.hostname = u.hostname.toLowerCase();
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
  return u.href;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function createCloneService(app: FastifyInstance, admin: AdminService) {
  const env = app.config;
  // BullMQ cần kết nối riêng với maxRetriesPerRequest = null.
  const connection = createBullConnection(env.REDIS_URL);
  const queue = new Queue<CloneJobData, { storyId: string }>(CLONE_QUEUE, {
    connection,
    defaultJobOptions: { attempts: 1, removeOnComplete: { age: 24 * 3600 }, removeOnFail: { age: 7 * 24 * 3600 } },
  });
  const fetchOpts = { allowPrivateHosts: env.CLONE_ALLOW_PRIVATE_HOSTS };

  async function process(job: Job<CloneJobData, { storyId: string }>): Promise<{ storyId: string }> {
    const user = await app.prisma.user.findUnique({
      where: { id: job.data.userId },
      select: { id: true, email: true, displayName: true, role: true },
    });
    if (!user) throw new Error('Người tạo job không còn tồn tại');
    const actor: SessionUser = user;

    const page = await safeFetchHtml(job.data.url, fetchOpts);
    const story = extractStory(page.html, page.url);
    if (story.chapterLinks.length === 0) throw new Error('Không tìm thấy danh sách chương trên trang này');

    const links = story.chapterLinks.slice(0, job.data.maxChapters);
    // Truyện clone luôn ở trạng thái nháp: phải có người kiểm tra quyền đăng lại trước khi công khai.
    const created = await admin.createStory(
      actor,
      {
        title: story.title.slice(0, 200),
        authorName: story.author,
        description: story.description.slice(0, 5000),
        genres: story.genres,
        freeChapterCount: 20,
        status: 'ONGOING',
        publishState: 'DRAFT',
      },
      { sourceUrl: job.data.url },
    );

    const progress = (done: number): Promise<void> =>
      job.updateProgress({ done, total: links.length, storyId: created.id } satisfies CloneProgress);
    await progress(0);

    let batch: { title: string; contentText: string }[] = [];
    let done = 0;
    const flush = async (): Promise<void> => {
      if (batch.length === 0) return;
      await admin.bulkCreateChapters(actor, created.id, { chapters: batch, publishState: 'DRAFT', skipDuplicates: true });
      batch = [];
    };

    for (const link of links) {
      if (done > 0 && env.CLONE_REQUEST_DELAY_MS > 0) await sleep(env.CLONE_REQUEST_DELAY_MS); // lịch sự với site nguồn
      try {
        const res = await safeFetchHtml(link.url, fetchOpts);
        const chapter = extractChapter(res.html, link.title || `Chương ${done + 1}`);
        if (chapter.contentText.length > 0) batch.push({ title: chapter.title, contentText: chapter.contentText.slice(0, 200_000) });
      } catch (err) {
        app.log.warn({ err, url: link.url }, 'clone: bỏ qua chương lỗi');
      }
      done++;
      if (batch.length >= BATCH_SIZE) await flush();
      if (done % 5 === 0 || done === links.length) await progress(done);
    }
    await flush();
    return { storyId: created.id };
  }

  let worker: Worker<CloneJobData, { storyId: string }> | null = null;
  let workerConnection: Redis | null = null;

  return {
    startWorker(): void {
      workerConnection = connection.duplicate();
      worker = new Worker(CLONE_QUEUE, process, { connection: workerConnection, concurrency: 1 });
      worker.on('failed', (job, err) => app.log.warn({ jobId: job?.id, err: err.message }, 'clone job failed'));
    },

    /** 200 nếu đã clone URL này trước đó, 202 kèm jobId nếu vừa đưa vào hàng đợi. */
    async enqueue(rawUrl: string, actor: SessionUser, maxChapters?: number): Promise<{ status: 200 | 202; body: CloneAccepted }> {
      let url: string;
      try {
        url = normalizeUrl(rawUrl);
      } catch {
        throw new AppError(400, 'INVALID_URL', 'URL không hợp lệ');
      }
      const existing = await app.prisma.story.findUnique({ where: { sourceUrl: url }, select: { id: true } });
      if (existing) return { status: 200, body: { status: 'already_cloned', jobId: null, storyId: existing.id } };

      // jobId cố định theo URL: hai request cùng lúc chỉ tạo một job.
      const jobId = `clone-${createHash('sha1').update(url).digest('hex').slice(0, 16)}`;
      const old = await queue.getJob(jobId);
      if (old && (await old.isFailed())) await old.remove();
      await queue.add(
        'clone',
        { url, userId: actor.id, maxChapters: Math.min(maxChapters ?? env.CLONE_MAX_CHAPTERS, env.CLONE_MAX_CHAPTERS) },
        { jobId },
      );
      return { status: 202, body: { status: 'queued', jobId, storyId: null } };
    },

    async status(jobId: string, actor: SessionUser): Promise<CloneJob> {
      const job = await queue.getJob(jobId);
      if (!job || (job.data.userId !== actor.id && actor.role !== 'ADMIN')) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy job');
      const state = await job.getState();
      const p = (typeof job.progress === 'object' ? job.progress : {}) as Partial<CloneProgress>;
      return {
        jobId,
        state,
        progress: { done: p.done ?? 0, total: p.total ?? 0 },
        storyId: job.returnvalue?.storyId ?? p.storyId ?? null,
        error: job.failedReason ?? null,
      };
    },

    async close(): Promise<void> {
      // Queue vừa tạo xong mà đóng ngay (vd. test tạo app rồi close luôn) thì BullMQ còn đang
      // khởi tạo kết nối; cắt ngang lúc đó sinh unhandled rejection "Connection is closed".
      await queue.waitUntilReady().catch(() => undefined);
      await worker?.close();
      await queue.close();
      if (workerConnection) await closeRedis(workerConnection);
      await closeRedis(connection);
    },
  };
}
