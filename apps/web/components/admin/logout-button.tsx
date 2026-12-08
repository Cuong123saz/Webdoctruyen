'use client';

import { useRouter } from 'next/navigation';
import { api } from '@/lib/api-client';

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="mt-2 text-brand-600 hover:underline"
      onClick={async () => {
        await api('/auth/logout', { method: 'POST' });
        router.replace('/admin/login');
        router.refresh();
      }}
    >
      Đăng xuất
    </button>
  );
}
