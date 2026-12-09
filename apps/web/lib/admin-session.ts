import 'server-only';
import { redirect } from 'next/navigation';
import { can, type Me, type Permission, type Role } from '@doc-truyen/shared';
import { apiGet, ApiError } from '@/lib/api-server';

export async function getMe(): Promise<(Me & { role: Role }) | null> {
  try {
    return await apiGet<Me & { role: Role }>('/auth/me', { notFoundOn404: false });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

/** Ẩn trang khi thiếu quyền. Chỉ là UX: API vẫn tự kiểm tra quyền ở mọi route. */
export async function requirePagePermission(permission: Permission): Promise<Me & { role: Role }> {
  const me = await getMe();
  if (!me) redirect('/admin/login');
  if (!can(me.role, permission)) redirect('/admin/truyen');
  return me;
}
