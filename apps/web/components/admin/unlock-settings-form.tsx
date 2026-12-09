'use client';

import { useState } from 'react';
import type { UnlockSettings } from '@doc-truyen/shared';
import { api, ClientApiError } from '@/lib/api-client';

const MAX = 100;

export function UnlockSettingsForm({ initial }: { initial: UnlockSettings }) {
  const [value, setValue] = useState(String(initial.noFillPerDay));
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const n = Number(value);
  const valid = value.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= MAX;

  async function save() {
    setStatus(null);
    setSaving(true);
    try {
      const res = await api<UnlockSettings>('/admin/unlock-settings', { method: 'PUT', body: { noFillPerDay: n } });
      setValue(String(res.noFillPerDay));
      setStatus({ ok: true, text: res.noFillPerDay === 0 ? 'Đã lưu. Không có quảng cáo thì người đọc phải chờ, không được mở miễn phí.' : 'Đã lưu, có hiệu lực ngay.' });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof ClientApiError ? err.message : 'Không lưu được' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
      <h2 className="font-semibold">Mở khóa chương</h2>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Số lượt mở khóa khi không có quảng cáo, mỗi người đọc mỗi ngày</span>
        <input
          type="number"
          min={0}
          max={MAX}
          step={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className={`w-28 rounded-lg border px-3 py-2 ${valid ? 'border-stone-300' : 'border-red-400'}`}
          aria-invalid={!valid}
        />
        <span className="mt-1 block text-xs text-stone-500">
          Khi mạng quảng cáo không trả quảng cáo, người đọc vẫn được mở chương, tối đa số lượt này mỗi ngày. Một IP được gấp 10 lần (nhiều người có thể
          dùng chung mạng). Đặt 0 để tắt.
        </span>
      </label>
      {!valid && <p className="text-sm text-red-600">Nhập số nguyên từ 0 đến {MAX}.</p>}
      {status && <p className={`text-sm ${status.ok ? 'text-emerald-700' : 'text-red-600'}`} role="status">{status.text}</p>}
      <button
        disabled={!valid || saving}
        onClick={() => void save()}
        className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
      >
        Lưu
      </button>
    </section>
  );
}
