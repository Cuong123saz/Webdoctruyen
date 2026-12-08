import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

/**
 * Test chạy trên database riêng (TEST_DATABASE_URL), không bao giờ đụng DB dev.
 * Mỗi lần chạy: migrate deploy + seed lại từ đầu.
 */
export default function setup(): void {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://app:app@localhost:5432/doctruyen_test';
  process.env.DATABASE_URL = url;
  const dbDir = resolve(import.meta.dirname, '../../../packages/db');
  const env = { ...process.env, DATABASE_URL: url };
  execSync('npx prisma migrate deploy', { cwd: dbDir, env, stdio: 'ignore' });
  execSync('npx tsx prisma/seed.ts', { cwd: dbDir, env, stdio: 'ignore' });
}
