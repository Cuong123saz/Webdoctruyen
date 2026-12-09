import { config } from 'dotenv';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

config({ path: resolve(import.meta.dirname, '../../.env'), quiet: true });

const url = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  // `prisma generate` (chạy trong postinstall) không cần kết nối DB.
  // Không ép có DATABASE_URL ở đây để `pnpm install` không vỡ khi chưa tạo .env;
  // migrate/seed vẫn báo lỗi rõ ràng nếu thiếu.
  ...(url ? { datasource: { url } } : {}),
});
