'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ClientApiError } from '@/lib/api-client';

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(form: FormData) {
    setPending(true);
    setError(null);
    try {
      await api('/auth/login', { method: 'POST', body: { email: form.get('email'), password: form.get('password') } });
      router.replace('/admin');
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : 'Không đăng nhập được');
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-[70vh] place-items-center px-4">
      <form action={onSubmit} className="w-full max-w-sm space-y-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold">Đăng nhập quản trị</h1>
        <label className="block text-sm">
          <span className="mb-1 block text-stone-600">Email</span>
          <input name="email" type="email" required defaultValue="admin@demo.local" className="w-full rounded-lg border border-stone-300 px-3 py-2" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-stone-600">Mật khẩu</span>
          <input name="password" type="password" required className="w-full rounded-lg border border-stone-300 px-3 py-2" />
        </label>
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        <button disabled={pending} className="w-full rounded-lg bg-brand-600 py-2.5 font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
          {pending ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </button>
        <div className="space-y-1 text-xs text-stone-500">
          <p>Tài khoản demo (email / mật khẩu):</p>
          <ul className="space-y-0.5 font-mono">
            <li>admin@demo.local / admin12345</li>
            <li>editor@demo.local / editor12345</li>
            <li>tacgia@demo.local / tacgia12345</li>
            <li>docgia@demo.local / docgia12345 <span className="font-sans">(không vào được quản trị)</span></li>
          </ul>
        </div>
      </form>
    </main>
  );
}
