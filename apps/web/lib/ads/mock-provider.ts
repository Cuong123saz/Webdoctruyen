import type { PublicAdSlot } from '@doc-truyen/shared';
import { displayConfig, type AdProvider, type RewardResult } from './types.ts';

export interface RewardedRequest {
  sponsor: string;
  cta: string;
  durationSeconds: number;
  resolve: (result: RewardResult) => void;
}

type Listener = (req: RewardedRequest) => void;
let listener: Listener | null = null;

/** <RewardedHost/> đăng ký ở đây để vẽ lớp phủ quảng cáo giả. */
export function onRewardedRequest(fn: Listener): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

/**
 * Provider giả để demo cho khách khi chưa có tài khoản mạng quảng cáo.
 * Đổi sang provider thật bằng NEXT_PUBLIC_AD_PROVIDER=gpt, không sửa trang đọc.
 */
export const mockProvider: AdProvider = {
  name: 'mock',
  showRewarded(slot: PublicAdSlot): Promise<RewardResult> {
    const cfg = displayConfig(slot);
    return new Promise((resolve) => {
      if (!listener) {
        resolve({ status: 'no_fill' });
        return;
      }
      listener({
        sponsor: cfg.sponsor ?? 'Nhà tài trợ',
        cta: cfg.cta ?? 'Tìm hiểu thêm',
        durationSeconds: cfg.durationSeconds ?? 5,
        resolve,
      });
    });
  },
};
