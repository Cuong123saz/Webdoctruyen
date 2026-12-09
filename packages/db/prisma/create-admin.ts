/**
 * Tạo (hoặc nâng quyền) tài khoản ADMIN cho môi trường thật, thay cho seed demo.
 *   ADMIN_EMAIL=ban@site.vn ADMIN_PASSWORD='...' pnpm --filter @doc-truyen/db create-admin
 * Mật khẩu lấy từ biến môi trường (không qua tham số dòng lệnh để không lọt vào shell history / ps).
 */
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { hash } from 'argon2';
import { createPrismaClient } from '../src/index.ts';

config({ path: resolve(import.meta.dirname, '../../../.env'), quiet: true });

const MIN_PASSWORD = 12;
const url = process.env.DATABASE_URL;
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD ?? '';
const displayName = process.env.ADMIN_NAME?.trim() || 'Quản trị viên';

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

if (!url) fail('DATABASE_URL chưa được cấu hình');
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('ADMIN_EMAIL không hợp lệ');
if (password.length < MIN_PASSWORD) fail(`ADMIN_PASSWORD phải có ít nhất ${MIN_PASSWORD} ký tự`);
if (/12345|password|admin/i.test(password)) fail('ADMIN_PASSWORD quá dễ đoán');

const prisma = createPrismaClient(url);
try {
  const user = await prisma.user.upsert({
    where: { email },
    update: { role: 'ADMIN', passwordHash: await hash(password) },
    create: { email, displayName, role: 'ADMIN', passwordHash: await hash(password) },
  });
  console.log(`Đã tạo/cập nhật ADMIN: ${user.email}`);
} finally {
  await prisma.$disconnect();
}
