import { buildApp } from './app.ts';
import { loadEnv } from './config/env.ts';
import { startMaintenance } from './jobs/scheduler.ts';

const env = loadEnv();
const app = await buildApp(env);
await startMaintenance(app);

const shutdown = async (signal: string): Promise<void> => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: env.API_PORT, host: env.API_HOST });
