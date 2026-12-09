import { ADSENSE_SLOT_PATTERN, type AdSource, type PublicAdSlot } from '@doc-truyen/shared';

const ADSENSE_SLOT_RE = new RegExp(ADSENSE_SLOT_PATTERN);
const IMAGE_RE = /^(https:\/\/|\/api\/uploads\/)/;

export type RewardResult =
  | { status: 'granted' }
  | { status: 'closed' } // người đọc đóng trước khi xem xong
  | { status: 'no_fill' }; // không có quảng cáo: vẫn mở khóa để người đọc không bị kẹt

export interface AdProvider {
  readonly name: 'mock' | 'gpt';
  showRewarded(slot: PublicAdSlot): Promise<RewardResult>;
}

/** Cấu hình hiển thị đọc từ slot.config (JSON do admin chỉnh). */
export interface SlotDisplayConfig {
  source: AdSource;
  /** Slot direct có link đích (link thật nằm ở server, web chỉ biết /api/ads/click/:key) */
  hasLink: boolean;
  imageUrl?: string;
  adSlotId?: string;
  width?: number;
  height?: number;
  mobileHeight?: number;
  afterParagraph?: number;
  label?: string;
  sponsor?: string;
  cta?: string;
  durationSeconds?: number;
  adUnitPath?: string;
}

export function displayConfig(slot: PublicAdSlot): SlotDisplayConfig {
  const c = slot.config;
  const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
  const source: AdSource = c.source === 'direct' || c.source === 'adsense' ? c.source : 'demo';
  const imageUrl = str(c.imageUrl);
  const adSlotId = str(c.adSlotId);
  return {
    source,
    hasLink: c.hasLink === true,
    // Kiểm tra lại ở web: các giá trị này được đưa vào thuộc tính HTML, không tin dữ liệu chưa validate.
    imageUrl: imageUrl && IMAGE_RE.test(imageUrl) ? imageUrl : undefined,
    adSlotId: adSlotId && ADSENSE_SLOT_RE.test(adSlotId) ? adSlotId : undefined,
    width: num(c.width),
    height: num(c.height),
    mobileHeight: num(c.mobileHeight),
    afterParagraph: num(c.afterParagraph),
    label: str(c.label),
    sponsor: str(c.sponsor),
    cta: str(c.cta),
    durationSeconds: num(c.durationSeconds),
    adUnitPath: str(c.adUnitPath),
  };
}
