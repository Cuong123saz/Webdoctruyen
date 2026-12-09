'use client';

import { useEffect, useRef } from 'react';
import type { PublicAdSlot } from '@doc-truyen/shared';
import { ADSENSE_CLIENT_PATTERN } from '@doc-truyen/shared';
import { displayConfig, type SlotDisplayConfig } from '@/lib/ads';

const ADSENSE_CLIENT_RE = new RegExp(ADSENSE_CLIENT_PATTERN);
import { api } from '@/lib/api-client';

function track(slotKey: string, type: 'impression' | 'click'): void {
  api('/ads/events', { method: 'POST', body: { slotKey, type } }).catch(() => undefined);
}

/**
 * Một vị trí quảng cáo. Luôn giữ sẵn chiều cao để chữ không bị đẩy (CLS),
 * ẩn/hiện theo thiết bị bằng CSS để không lệch giữa server và client.
 * Nguồn (demo / trực tiếp / AdSense) do admin chọn trong CMS cho từng vị trí.
 */
export function AdSlot({
  slot,
  className = '',
  adsenseClient = null,
}: {
  slot: PublicAdSlot | undefined;
  className?: string;
  /** Mã nhà xuất bản AdSense từ Cài đặt; null thì slot nguồn adsense không hiện. */
  adsenseClient?: string | null;
}) {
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
  const client = adsenseClient && ADSENSE_CLIENT_RE.test(adsenseClient) ? adsenseClient : null;
  // AdSense chưa có mã nhà xuất bản hoặc mã đơn vị: không vẽ gì, tránh khung trống.
  if (cfg.source === 'adsense' && (!client || !cfg.adSlotId)) return null;

  return (
    <aside
      ref={ref}
      data-ad-slot={slot.key}
      aria-label="Quảng cáo"
      className={`${deviceClass} ${className}`}
      style={{ ['--h' as string]: `${height}px`, ['--mh' as string]: `${mobileHeight}px` }}
    >
      <div className="mb-1 text-center text-[10px] uppercase tracking-widest opacity-50">Quảng cáo</div>
      {cfg.source === 'adsense' && client && cfg.adSlotId ? (
        <AdsenseUnit client={client} slotId={cfg.adSlotId} width={cfg.width} />
      ) : cfg.source === 'direct' ? (
        <DirectAd slot={slot} cfg={cfg} />
      ) : (
        <DemoAd slot={slot} cfg={cfg} />
      )}
    </aside>
  );
}

const boxClass = 'mx-auto flex h-[var(--mh)] w-full overflow-hidden rounded-xl md:h-[var(--h)]';

/** Khung chữ dùng chung cho demo và quảng cáo trực tiếp không có ảnh. */
function TextCreative({ cfg, demo }: { cfg: SlotDisplayConfig; demo: boolean }) {
  const tall = (cfg.height ?? 90) > 200;
  return (
    <span className={`flex h-full w-full px-5 ${tall ? 'flex-col items-center justify-center gap-6 text-center' : 'items-center justify-between gap-4 text-left'}`}>
      <span className="min-w-0">
        {/* Nhãn (vd "Banner 728×90") là ghi chú nội bộ cho khung demo, không bao giờ hiện cho quảng cáo thật. */}
        {demo && <span className="block text-[11px] text-stone-500">{cfg.label ?? 'Quảng cáo'} · DEMO</span>}
        <span className="block truncate text-base font-semibold">{cfg.sponsor ?? 'Nhà tài trợ'}</span>
      </span>
      <span className="shrink-0 rounded-full bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white">{cfg.cta ?? 'Xem'}</span>
    </span>
  );
}

function DemoAd({ slot, cfg }: { slot: PublicAdSlot; cfg: SlotDisplayConfig }) {
  return (
    <a
      href="#"
      onClick={(e) => {
        e.preventDefault();
        track(slot.key, 'click');
      }}
      className={`${boxClass} border border-dashed border-amber-300 bg-gradient-to-br from-amber-50 to-orange-100 text-stone-800`}
      style={{ maxWidth: cfg.width }}
    >
      <TextCreative cfg={cfg} demo />
    </a>
  );
}

/**
 * Quảng cáo bán trực tiếp. href trỏ về API của mình (/api/ads/click/:key): server đếm click rồi 302
 * tới link đích trong DB. rel="sponsored" theo yêu cầu của Google cho link trả phí (không truyền PageRank).
 */
function DirectAd({ slot, cfg }: { slot: PublicAdSlot; cfg: SlotDisplayConfig }) {
  const creative = cfg.imageUrl ? (
    // Ảnh có thể ở domain ngoài (https) nên dùng <img>, không dùng next/image.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={cfg.imageUrl} alt={cfg.sponsor ?? 'Quảng cáo'} loading="lazy" className="h-full w-full object-contain" />
  ) : (
    <TextCreative cfg={cfg} demo={false} />
  );
  const cls = `${boxClass} items-center justify-center border border-stone-200 bg-white text-stone-800`;
  if (!cfg.hasLink) return <div className={cls} style={{ maxWidth: cfg.width }}>{creative}</div>;
  return (
    <a href={`/api/ads/click/${encodeURIComponent(slot.key)}`} target="_blank" rel="sponsored noopener" className={cls} style={{ maxWidth: cfg.width }}>
      {creative}
    </a>
  );
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/** Một đơn vị AdSense. Script adsbygoogle.js đã nạp ở layout (components/adsense-script.tsx). */
function AdsenseUnit({ client, slotId, width }: { client: string; slotId: string; width?: number }) {
  const pushed = useRef(false);
  useEffect(() => {
    if (pushed.current) return; // React dev chạy effect 2 lần; push 2 lần AdSense sẽ báo lỗi
    pushed.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle ?? []).push({});
    } catch {
      // Bị trình chặn quảng cáo: bỏ qua, không làm hỏng trang đọc
    }
  }, []);
  return (
    <ins
      className="adsbygoogle mx-auto h-[var(--mh)] md:h-[var(--h)]"
      style={{ display: 'block', maxWidth: width }}
      data-ad-client={client}
      data-ad-slot={slotId}
      data-full-width-responsive="false"
    />
  );
}
