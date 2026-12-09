import { Queue, Worker } from 'bullmq';
import { closeRedis, createBullConnection } from '../lib/redis.ts';
import type { FastifyInstance } from 'fastify';
import { cleanupExpiredUnlocks } from './cleanup.ts';
import { rollupRecentAdStats } from './stats-rollup.ts';
import { flushViews } from './view-flusher.ts';

const QUEUE = 'maintenance';

type JobName = 'flush-views' | 'rollup-ad-stats' | 'cleanup-unlocks';

/**
 * Việc định kỳ chạy qua BullMQ thay vì setInterval:
 * job scheduler có id cố định nên dù chạy 5 instance API, mỗi lượt chỉ tạo đúng 1 job
 * và chỉ 1 worker nhận. setInterval thì 5 instance chạy 5 lần.
 */
export async function startMaintenance(app: FastifyInstance): Promise<void> {
  const connection = createBullConnection(app.config.REDIS_URL);
  const workerConnection = connection.duplicate();
  const queue = new Queue<object, unknown, JobName>(QUEUE, { connection });

  const opts = { removeOnComplete: { count: 50 }, removeOnFail: { count: 200 } };
  await queue.upsertJobScheduler('flush-views', { every: 60_000 }, { name: 'flush-views', opts });
  await queue.upsertJobScheduler('rollup-ad-stats', { every: 10 * 60_000 }, { name: 'rollup-ad-stats', opts });
  await queue.upsertJobScheduler('cleanup-unlocks', { pattern: '0 3 * * *', tz: 'Asia/Ho_Chi_Minh' }, { name: 'cleanup-unlocks', opts });

  const worker = new Worker<object, unknown, JobName>(
    QUEUE,
    async (job) => {
      switch (job.name) {
        case 'flush-views':
          return { flushed: await flushViews(app) };
        case 'rollup-ad-stats':
          return rollupRecentAdStats(app);
        case 'cleanup-unlocks':
          return { deleted: await cleanupExpiredUnlocks(app) };
      }
    },
    { connection: workerConnection, concurrency: 1 },
  );
  worker.on('failed', (job, err) => app.log.error({ job: job?.name, err: err.message }, 'maintenance job failed'));

  app.addHook('onClose', async () => {
    await worker.close();
    await queue.close();
    // Đẩy nốt lượt xem còn trong Redis trước khi tắt
    await flushViews(app).catch((err: unknown) => app.log.error({ err }, 'final flush failed'));
    await closeRedis(workerConnection);
    await closeRedis(connection);
  });
}
