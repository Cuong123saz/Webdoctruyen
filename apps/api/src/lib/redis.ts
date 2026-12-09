import { Redis } from 'ioredis';

/**
 * Kết nối riêng cho BullMQ (Queue/Worker bắt buộc maxRetriesPerRequest = null).
 * Phải tự đóng bằng closeRedis(): BullMQ không đóng connection do mình truyền vào.
 */
export function createBullConnection(url: string): Redis {
  return new Redis(url, { maxRetriesPerRequest: null });
}

/**
 * Đóng êm: QUIT chờ các lệnh đang chạy trả lời xong rồi mới cắt.
 * disconnect() cắt ngang, lệnh đang chờ bị reject "Connection is closed"
 * và thành unhandled rejection (đây là lý do CI đỏ ngẫu nhiên).
 */
export async function closeRedis(conn: Redis): Promise<void> {
  if (conn.status === 'end') return;
  try {
    await conn.quit();
  } catch {
    conn.disconnect();
  }
}
