import { ADSENSE_SLOT_PATTERN, type AdSource, type PublicAdSlot } from '@doc-truyen/shared';

const ADSENSE_SLOT_RE = new RegExp(ADSENSE_SLOT_PATTERN);
export const AD_IMAGE_RE = /^(https:\/\/|\/api\/uploads\/)/;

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
  const adSlotId = str(c.adSlotId);
  return {
    source,
    // Kiểm tra lại ở web: giá trị được đưa vào thuộc tính HTML, không tin dữ liệu chưa validate.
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

/**
 * Chọn một chiến dịch theo trọng số (weight 2 hiện gấp đôi weight 1).
 * Gọi ở Server Component để HTML server và client giống nhau (không lệch hydration).
 */
export function pickCampaign<T extends { weight: number }>(campaigns: T[], rnd: number = Math.random()): T | undefined {
  const total = campaigns.reduce((a, c) => a + Math.max(1, c.weight), 0);
  let r = rnd * total;
  for (const c of campaigns) {
    r -= Math.max(1, c.weight);
    if (r < 0) return c;
  }
  return campaigns.at(-1);
}
