import 'server-only';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Gọi API từ Server Component. Chuyển tiếp cookie của người đọc để API
 * biết ai đang xem (trạng thái mở khóa chương phụ thuộc người xem).
 */
export async function apiGet<T>(path: string, opts: { notFoundOn404?: boolean } = {}): Promise<T> {
  const cookieHeader = (await cookies()).toString();
  const res = await fetch(`${API}${path}`, {
    headers: cookieHeader ? { cookie: cookieHeader } : {},
    cache: 'no-store',
  });
  if (res.status === 404 && opts.notFoundOn404 !== false) notFound();
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
    throw new ApiError(res.status, body.code ?? 'UNKNOWN', body.message ?? res.statusText);
  }
  return (await res.json()) as T;
}
