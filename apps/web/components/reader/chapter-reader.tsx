'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { ChapterView, PublicAdSlot, UnlockSession } from '@doc-truyen/shared';
import { AdSlot } from '@/components/ad-slot';
import { YoutubeAudio } from '@/components/story/youtube-audio';
import { displayConfig, getAdProvider } from '@/lib/ads';
import { api, ClientApiError } from '@/lib/api-client';
import { useOnline } from '@/lib/use-online';
import { getCaptchaToken } from '@/lib/turnstile';
import { readScrollRatio, saveLastChapter, saveScrollRatio } from '@/lib/reading-history';
import { SettingsPanel } from './settings-panel';
import { useReaderSettings, WIDTH_PX } from './settings';

type UnlockPhase = 'idle' | 'starting' | 'watching' | 'verifying' | 'offline';

const PHASE_LABEL: Record<UnlockPhase, string> = {
  idle: 'Xem quảng cáo để đọc tiếp',
  starting: 'Đang tải quảng cáo…',
  watching: 'Đang tải quảng cáo…',
  verifying: 'Đang mở khóa…',
  offline: 'Chờ có mạng để mở khóa…',
};

const PREFETCH_AT = 0.7;
const MID_AD_DEFAULT_AFTER = 6;

export function ChapterReader({ initial, slots, adsenseClient }: { initial: ChapterView; slots: PublicAdSlot[]; adsenseClient: string | null }) {
  const router = useRouter();
  const [chapter, setChapter] = useState<ChapterView>(initial);
  const [settings, updateSettings] = useReaderSettings();
  const [panelOpen, setPanelOpen] = useState(false);
  const [toolbarHidden, setToolbarHidden] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<UnlockPhase>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [justUnlocked, setJustUnlocked] = useState(false);
  const online = useOnline();
  /** Đã xem xong quảng cáo nhưng chưa gửi được kết quả (mất mạng): giữ lại để gửi khi có mạng, không bắt xem lại. */
  const captchaRef = useRef<HTMLDivElement>(null);
  const pending = useRef<{ sessionId: string; result: 'granted' | 'no_fill'; provider: string } | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const prefetched = useRef(false);

  const slot = useCallback((key: string) => slots.find((s) => s.key === key), [slots]);
  const base = `/truyen/${chapter.storySlug}`;
  const prevHref = chapter.prevNumber ? `${base}/chuong/${chapter.prevNumber}` : null;
  const nextHref = chapter.nextNumber ? `${base}/chuong/${chapter.nextNumber}` : null;

  // Lịch sử đọc + khôi phục vị trí cuộn (chỉ khi đọc được nội dung).
  useEffect(() => {
    if (chapter.locked) return;
    saveLastChapter(chapter.storySlug, chapter.number);
    const ratio = readScrollRatio(chapter.storySlug, chapter.number);
    if (ratio > 0.02) {
      requestAnimationFrame(() => window.scrollTo({ top: ratio * (document.documentElement.scrollHeight - window.innerHeight) }));
    }
  }, [chapter.locked, chapter.storySlug, chapter.number]);

  // Tính lượt xem sau 5 giây đọc thật (không tính bot/lướt qua). API tự chặn đếm trùng trong thời gian cooldown.
  useEffect(() => {
    if (chapter.locked) return;
    const t = setTimeout(() => {
      if (document.visibilityState !== 'visible') return;
      void fetch(`/api/stories/${chapter.storySlug}/chapters/${chapter.number}/track-view`, { method: 'POST', credentials: 'same-origin', keepalive: true });
    }, 5000);
    return () => clearTimeout(t);
  }, [chapter.locked, chapter.storySlug, chapter.number]);

  // Thanh công cụ ẩn khi cuộn xuống, hiện khi cuộn lên; lưu vị trí; tải trước chương sau ở 70%.
  useEffect(() => {
    let lastY = window.scrollY;
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? y / max : 0;
      setProgress(ratio);
      if (Math.abs(y - lastY) > 8) {
        setToolbarHidden(y > lastY && y > 120);
        lastY = y;
      }
      if (!chapter.locked) {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => saveScrollRatio(chapter.storySlug, chapter.number, ratio), 300);
        if (ratio >= PREFETCH_AT && nextHref && !prefetched.current) {
          prefetched.current = true;
          router.prefetch(nextHref);
        }
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      clearTimeout(saveTimer);
    };
  }, [chapter.locked, chapter.storySlug, chapter.number, nextHref, router]);

  // Phím ← → để chuyển chương.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey) return;
      if (e.key === 'ArrowLeft' && prevHref) router.push(prevHref);
      if (e.key === 'ArrowRight' && nextHref) router.push(nextHref);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prevHref, nextHref, router]);

  const isNetworkError = (err: unknown) => !(err instanceof ClientApiError);

  /** Gửi kết quả quảng cáo. Nội dung chương hiện ra tại chỗ, không tải lại trang. */
  async function complete(): Promise<void> {
    const p = pending.current;
    if (!p) return;
    setPhase('verifying');
    try {
      const view = await api<ChapterView>(`/unlock-sessions/${p.sessionId}/complete`, {
        method: 'POST',
        body: { result: p.result, provider: p.provider },
      });
      pending.current = null;
      setChapter(view);
      setJustUnlocked(true);
      setMessage(null);
      setPhase('idle');
      requestAnimationFrame(() =>
        contentRef.current?.querySelector('p:nth-of-type(4)')?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
      );
    } catch (err) {
      if (isNetworkError(err)) {
        // Phiên còn hạn 5 phút trên server: có mạng lại sẽ tự gửi, người đọc không phải xem lại quảng cáo.
        setPhase('offline');
        setMessage('Mất kết nối. Chương sẽ tự mở khi có mạng lại, bạn không cần xem lại quảng cáo.');
        return;
      }
      pending.current = null;
      setPhase('idle');
      setMessage(err instanceof ClientApiError ? err.message : 'Không mở khóa được, vui lòng thử lại.');
    }
  }

  async function unlock(): Promise<void> {
    setMessage(null);
    if (!navigator.onLine) {
      setMessage('Bạn đang offline. Kết nối mạng để xem quảng cáo và mở khóa.');
      return;
    }
    setPhase('starting');
    try {
      let captchaToken: string | null = null;
      if (captchaRef.current) {
        try {
          captchaToken = await getCaptchaToken(captchaRef.current);
        } catch {
          setPhase('idle');
          setMessage('Không xác minh được trình duyệt. Tải lại trang rồi thử lại.');
          return;
        }
      }
      const session = await api<UnlockSession>('/unlock-sessions', {
        method: 'POST',
        body: { storySlug: chapter.storySlug, chapterNumber: chapter.number, ...(captchaToken && { captchaToken }) },
      });
      const provider = getAdProvider();
      const rewardedSlot = slot('reader.unlock');
      setPhase('watching');
      const result = rewardedSlot ? await provider.showRewarded(rewardedSlot) : ({ status: 'no_fill' } as const);
      if (result.status === 'closed') {
        setPhase('idle');
        setMessage('Bạn cần xem hết quảng cáo để mở khóa chương này.');
        return;
      }
      // Mất mạng lúc đang tải quảng cáo thì provider báo no_fill: không coi đó là "hết quảng cáo".
      if (result.status === 'no_fill' && !navigator.onLine) {
        setPhase('idle');
        setMessage('Bạn đang offline. Kết nối mạng để xem quảng cáo và mở khóa.');
        return;
      }
      pending.current = { sessionId: session.sessionId, result: result.status, provider: provider.name };
      await complete();
    } catch (err) {
      setPhase('idle');
      setMessage(
        isNetworkError(err)
          ? 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.'
          : err instanceof ClientApiError
            ? err.message
            : 'Không mở khóa được, vui lòng thử lại.',
      );
    }
  }

  // Có mạng lại: gửi nốt kết quả quảng cáo đang chờ.
  useEffect(() => {
    if (online && phase === 'offline' && pending.current) void complete();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, phase]);


  const midSlot = slot('reader.mid');
  const midAfter = midSlot ? (displayConfig(midSlot).afterParagraph ?? MID_AD_DEFAULT_AFTER) : Infinity;
  const paragraphs = chapter.locked ? chapter.preview : chapter.paragraphs;
  const textStyle = {
    fontSize: `${settings.fontSize}px`,
    lineHeight: settings.lineHeight,
    fontFamily: settings.font === 'serif' ? 'var(--font-literata), Georgia, serif' : 'var(--font-be), system-ui, sans-serif',
  };

  return (
    <div className="reader min-h-screen" data-theme={settings.theme}>
      {/* Thanh công cụ */}
      <div
        className={`sticky top-0 z-30 border-b backdrop-blur transition-transform duration-200 ${toolbarHidden && !panelOpen ? '-translate-y-full' : ''}`}
        style={{ borderColor: 'var(--reader-border)', background: 'color-mix(in srgb, var(--reader-bg) 92%, transparent)' }}
      >
        <div className="relative mx-auto flex h-12 max-w-6xl items-center gap-3 px-4 text-sm">
          <Link href={base} className="truncate font-medium hover:underline" title={chapter.storyTitle}>
            ← {chapter.storyTitle}
          </Link>
          <span className="hidden shrink-0 opacity-60 sm:inline">Chương {chapter.number}/{chapter.totalChapters}</span>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" onClick={() => setPanelOpen((o) => !o)} aria-expanded={panelOpen} className="rounded-lg px-3 py-1.5 font-serif text-base font-semibold hover:bg-black/5" title="Tùy chỉnh đọc">
              Aa
            </button>
          </div>
          {panelOpen && (
            <div className="absolute right-4 top-full">
              <SettingsPanel settings={settings} onChange={updateSettings} onClose={() => setPanelOpen(false)} />
            </div>
          )}
        </div>
        <div className="h-0.5 bg-brand-500 transition-[width]" style={{ width: `${progress * 100}%` }} />
      </div>

      <div className="mx-auto flex max-w-6xl justify-center gap-8 px-4 py-6">
        <article className="min-w-0 flex-1" style={{ maxWidth: WIDTH_PX[settings.width] }}>
          <AdSlot adsenseClient={adsenseClient} slot={slot('reader.top')} className="mb-8" />

          <header className="mb-8 text-center">
            {chapter.headerImageUrl && (
              // URL đã validate ở API (http/https hoặc file upload). Không dùng next/image vì ảnh có thể ở domain ngoài.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={chapter.headerImageUrl}
                alt={`Ảnh chương ${chapter.number}`}
                className="mb-6 max-h-[420px] w-full rounded-xl object-cover"
                fetchPriority="high"
              />
            )}
            <p className="text-sm opacity-60">{chapter.storyTitle}</p>
            <h1 className="mt-1 text-2xl font-bold md:text-3xl" style={{ fontFamily: textStyle.fontFamily }}>
              Chương {chapter.number}: {chapter.title}
            </h1>
            <p className="mt-2 text-xs opacity-50">{chapter.wordCount.toLocaleString('vi-VN')} chữ</p>
            <YoutubeAudio url={chapter.storyAudioUrl} className="mx-auto mt-4 max-w-md text-left" />
            {justUnlocked && (
              <p className="mt-3 inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">
                {!chapter.locked && chapter.unlockedUntil
                  ? `Đã mở khóa đến ${new Date(chapter.unlockedUntil).toLocaleString('vi-VN')}`
                  : 'Đã mở khóa cho lượt đọc này. Tải lại trang sẽ cần xem quảng cáo lại.'}
              </p>
            )}
          </header>

          <div ref={contentRef} className={`reader-content relative ${chapter.locked ? 'select-none' : ''}`} style={textStyle}>
            {paragraphs.map((p, i) => (
              <Fragment key={i}>
                <p>{p}</p>
                {!chapter.locked && i + 1 === midAfter && paragraphs.length > midAfter + 2 && <AdSlot adsenseClient={adsenseClient} slot={midSlot} className="my-8" />}
              </Fragment>
            ))}
            {chapter.locked && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32" style={{ background: 'linear-gradient(transparent, var(--reader-bg))' }} />}
          </div>

          {chapter.locked && (
            <section className="mt-2 rounded-2xl border p-6 text-center" style={{ borderColor: 'var(--reader-border)', background: 'var(--reader-card)' }}>
              <p className="text-3xl" aria-hidden>🔒</p>
              <h2 className="mt-2 text-lg font-bold">Chương này cần mở khóa</h2>
              <p className="mx-auto mt-1 max-w-sm text-sm opacity-70">
                Xem một quảng cáo ngắn để đọc trọn chương. Quảng cáo giúp tác giả tiếp tục sáng tác.
              </p>
              <button
                type="button"
                onClick={() => void unlock()}
                disabled={phase !== 'idle' || !online}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white shadow hover:bg-brand-700 disabled:opacity-60"
              >
                ▶ {!online && phase !== 'offline' ? 'Đang offline' : PHASE_LABEL[phase]}
              </button>
              {/* Turnstile tự hiện ô xác minh ở đây khi cần (thường không hiện gì) */}
              <div ref={captchaRef} className="mt-3 flex justify-center empty:hidden" />
              {!online && phase === 'idle' && !message && (
                <p className="mt-3 text-sm opacity-70" role="status">Bạn đang offline. Kết nối mạng để xem quảng cáo và mở khóa.</p>
              )}
              {message && <p className="mt-3 text-sm text-red-600" role="alert">{message}</p>}
            </section>
          )}

          <nav className="my-10 grid grid-cols-3 gap-3 text-sm font-medium">
            {prevHref ? (
              <Link href={prevHref} className="rounded-xl border px-3 py-3 text-center hover:bg-black/5" style={{ borderColor: 'var(--reader-border)' }}>← Chương trước</Link>
            ) : (
              <span className="rounded-xl border px-3 py-3 text-center opacity-40" style={{ borderColor: 'var(--reader-border)' }}>← Chương trước</span>
            )}
            <Link href={`${base}#danh-sach`} className="rounded-xl border px-3 py-3 text-center hover:bg-black/5" style={{ borderColor: 'var(--reader-border)' }}>Danh sách</Link>
            {nextHref ? (
              <Link href={nextHref} className="rounded-xl bg-brand-600 px-3 py-3 text-center text-white hover:bg-brand-700">Chương sau →</Link>
            ) : (
              <span className="rounded-xl border px-3 py-3 text-center opacity-40" style={{ borderColor: 'var(--reader-border)' }}>Hết chương</span>
            )}
          </nav>

          <AdSlot adsenseClient={adsenseClient} slot={slot('reader.bottom')} className="mb-10" />
          <p className="pb-8 text-center text-xs opacity-40">Mẹo: dùng phím ← → để chuyển chương</p>
        </article>

        <div className="hidden w-[300px] shrink-0 xl:block">
          <div className="sticky top-20">
            <AdSlot adsenseClient={adsenseClient} slot={slot('reader.side')} />
          </div>
        </div>
      </div>
    </div>
  );
}
