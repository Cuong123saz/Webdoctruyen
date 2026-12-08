'use client';

import { useEffect, useRef } from 'react';
import type { PublicAdSlot } from '@doc-truyen/shared';
import { AD_PROVIDER_NAME, displayConfig } from '@/lib/ads';
import { api } from '@/lib/api-client';

function track(slotKey: string, type: 'impression' | 'click'): void {
  api('/ads/events', { method: 'POST', body: { slotKey, type } }).catch(() => undefined);
}

/**
 * Một vị trí quảng cáo. Luôn giữ sẵn chiều cao để chữ không bị đẩy (CLS),
 * ẩn/hiện theo thiết bị bằng CSS để không lệch giữa server và client.
 */
export function AdSlot({ slot, className = '' }: { slot: PublicAdSlot | undefined; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!slot || !el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!seen.current && entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.5)) {
          seen.current = true;
          track(slot.key, 'impression');
          io.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [slot]);

  if (!slot) return null;
  const cfg = displayConfig(slot);
  const deviceClass = slot.device === 'MOBILE' ? 'md:hidden' : slot.device === 'DESKTOP' ? 'hidden md:block' : '';
  const height = cfg.height ?? 90;
  const mobileHeight = cfg.mobileHeight ?? height;
  const tall = height > 200;

  return (
    <aside
      ref={ref}
      data-ad-slot={slot.key}
      aria-label="Quảng cáo"
      className={`${deviceClass} ${className}`}
      style={{ ['--h' as string]: `${height}px`, ['--mh' as string]: `${mobileHeight}px` }}
    >
      <div className="mb-1 text-center text-[10px] uppercase tracking-widest opacity-50">Quảng cáo</div>
      {AD_PROVIDER_NAME === 'mock' ? (
        <a
          href="#"
          onClick={(e) => {
            e.preventDefault();
            track(slot.key, 'click');
          }}
          className={`flex h-[var(--mh)] w-full overflow-hidden rounded-xl border border-dashed border-amber-300 bg-gradient-to-br from-amber-50 to-orange-100 px-5 text-stone-800 md:h-[var(--h)] ${tall ? 'flex-col items-center justify-center gap-6 text-center' : 'items-center justify-between gap-4 text-left'}`}
          style={{ maxWidth: cfg.width ? `${cfg.width}px` : undefined, marginInline: 'auto' }}
        >
          <span className="min-w-0">
            <span className="block text-[11px] text-stone-500">{cfg.label ?? 'Quảng cáo'} · DEMO</span>
            <span className="block truncate text-base font-semibold">{cfg.sponsor ?? 'Nhà tài trợ'}</span>
          </span>
          <span className="shrink-0 rounded-full bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white">{cfg.cta ?? 'Xem'}</span>
        </a>
      ) : (
        <div id={`gpt-${slot.key}`} className="mx-auto h-[var(--mh)] md:h-[var(--h)]" style={{ maxWidth: cfg.width }} />
      )}
    </aside>
  );
}
