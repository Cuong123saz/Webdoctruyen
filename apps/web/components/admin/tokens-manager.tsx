'use client';

import { useState } from 'react';
import type { ApiTokenInfo, CreatedApiToken } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';
import { timeAgo } from '@/lib/format';

export function TokensManager({ initial }: { initial: ApiTokenInfo[] }) {
  const [tokens, setTokens] = useState(initial);
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(f: FormData) {
    setError(null);
    try {
      const t = await api<CreatedApiToken>('/me/tokens', { method: 'POST', body: { name: String(f.get('name')) } });
      const { token, ...info } = t;
      setTokens((list) => [info, ...list]);
      setFresh(token);
      setCopied(false);
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : 'Không tạo được token');
    }
  }

  async function revoke(id: string) {
    setError(null);
    try {
      await api(`/me/tokens/${id}`, { method: 'DELETE' });
      setTokens((list) => list.filter((t) => t.id !== id));
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : 'Không thu hồi được');
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-5">
      <h2 className="font-semibold">Token của bạn</h2>
      {fresh && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          <p className="font-medium text-amber-900">Sao chép token ngay. Nó chỉ hiện một lần, hệ thống chỉ lưu bản băm.</p>
          <div className="mt-2 flex gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-white px-2 py-1.5 font-mono text-xs">{fresh}</code>
            <button
              onClick={() => void navigator.clipboard.writeText(fresh).then(() => setCopied(true))}
              className="rounded-lg border border-amber-400 px-3 text-xs hover:bg-amber-100"
            >
              {copied ? 'Đã chép' : 'Chép'}
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <form action={create} className="flex gap-2">
        <input name="name" required maxLength={60} placeholder="Tên token, ví dụ: Script nhập chương" className="w-72 rounded-lg border border-stone-300 px-3 py-2 text-sm" />
        <button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">Tạo token</button>
      </form>
      {tokens.length === 0 ? (
        <p className="text-sm text-stone-500">Chưa có token nào.</p>
      ) : (
        <ul className="divide-y divide-stone-100 text-sm">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 py-2">
              <div>
                <p className="font-medium">{t.name}</p>
                <p className="text-xs text-stone-500">
                  <span className="font-mono">{t.prefix}…</span> · tạo {timeAgo(t.createdAt)} · {t.lastUsedAt ? `dùng lần cuối ${timeAgo(t.lastUsedAt)}` : 'chưa dùng'}
                </p>
              </div>
              <button onClick={() => void revoke(t.id)} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs text-red-700 hover:bg-red-50">
                Thu hồi
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
