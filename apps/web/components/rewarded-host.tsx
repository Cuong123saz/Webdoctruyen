'use client';

import { useEffect, useState } from 'react';
import { onRewardedRequest, type RewardedRequest } from '@/lib/ads/mock-provider';

/** Lớp phủ quảng cáo có thưởng giả lập: đếm ngược, chỉ nhận thưởng khi xem đủ thời gian. */
export function RewardedHost() {
  const [req, setReq] = useState<RewardedRequest | null>(null);
  const [left, setLeft] = useState(0);

  useEffect(() => onRewardedRequest((r) => {
    setReq(r);
    setLeft(r.durationSeconds);
  }), []);

  useEffect(() => {
    if (!req || left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [req, left]);

  if (!req) return null;
  const done = left <= 0;
  const finish = (status: 'granted' | 'closed') => {
    req.resolve({ status });
    setReq(null);
  };
  const progress = Math.min(100, ((req.durationSeconds - left) / req.durationSeconds) * 100);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-label="Quảng cáo có thưởng">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-2 text-xs text-stone-500">
          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">Quảng cáo · DEMO</span>
          {done ? (
            <button type="button" onClick={() => finish('granted')} className="font-medium text-stone-700 hover:text-stone-900">
              Đóng ✕
            </button>
          ) : (
            <button type="button" onClick={() => finish('closed')} className="hover:text-stone-800">
              Bỏ qua (không nhận thưởng)
            </button>
          )}
        </div>
        <div className="flex aspect-video flex-col items-center justify-center gap-3 bg-gradient-to-br from-orange-400 via-rose-400 to-fuchsia-500 p-6 text-center text-white">
          <p className="text-sm uppercase tracking-widest opacity-80">Được tài trợ bởi</p>
          <p className="text-3xl font-bold">{req.sponsor}</p>
          <span className="rounded-full bg-white/20 px-4 py-1.5 text-sm font-medium backdrop-blur">{req.cta}</span>
        </div>
        <div className="h-1 bg-stone-200">
          <div className="h-1 bg-brand-500 transition-all duration-1000 ease-linear" style={{ width: `${progress}%` }} />
        </div>
        <div className="p-4 text-center">
          {done ? (
            <button
              type="button"
              onClick={() => finish('granted')}
              className="w-full rounded-xl bg-brand-600 py-3 font-semibold text-white hover:bg-brand-700"
            >
              Nhận thưởng và đọc tiếp
            </button>
          ) : (
            <p className="text-sm text-stone-600">
              Phần thưởng sau <strong className="tabular-nums text-stone-900">{left}</strong> giây
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
