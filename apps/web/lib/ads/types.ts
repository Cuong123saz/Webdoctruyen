import type { PublicAdSlot } from '@doc-truyen/shared';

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
  return {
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
