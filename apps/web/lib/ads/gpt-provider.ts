import type { PublicAdSlot } from '@doc-truyen/shared';
import { displayConfig, type AdProvider, type RewardResult } from './types.ts';

/**
 * Quảng cáo có thưởng qua Google Publisher Tag (Google Ad Manager).
 * Tài liệu: https://developers.google.com/publisher-tag/samples/display-rewarded-ad
 *
 * CHƯA KIỂM THỬ với tài khoản thật. Cần: tài khoản Ad Manager đủ điều kiện rewarded web,
 * ad unit path đặt trong slot.config.adUnitPath, và script GPT được nạp ở layout.
 */
interface GoogleTagSlot {
  addService(service: unknown): GoogleTagSlot;
}
interface RewardedEvent {
  slot: GoogleTagSlot;
  makeRewardedVisible?: () => void;
}
interface GoogleTag {
  cmd: Array<() => void>;
  enums: { OutOfPageFormat: { REWARDED: number } };
  defineOutOfPageSlot(path: string, format: number): GoogleTagSlot | null;
  pubads(): {
    addEventListener(name: string, fn: (e: RewardedEvent) => void): void;
    removeEventListener(name: string, fn: (e: RewardedEvent) => void): void;
  };
  enableServices(): void;
  display(slot: GoogleTagSlot): void;
  destroySlots(slots: GoogleTagSlot[]): void;
}

declare global {
  interface Window {
    googletag?: GoogleTag;
  }
}

export const gptProvider: AdProvider = {
  name: 'gpt',
  showRewarded(slot: PublicAdSlot): Promise<RewardResult> {
    const path = displayConfig(slot).adUnitPath;
    const gt = window.googletag;
    if (!gt || !path) return Promise.resolve({ status: 'no_fill' });

    return new Promise((resolve) => {
      gt.cmd.push(() => {
        const rewarded = gt.defineOutOfPageSlot(path, gt.enums.OutOfPageFormat.REWARDED);
        if (!rewarded) {
          resolve({ status: 'no_fill' }); // trình duyệt/trang không hỗ trợ rewarded
          return;
        }
        rewarded.addService(gt.pubads());
        let settled = false;
        const finish = (result: RewardResult): void => {
          if (settled) return;
          settled = true;
          pubads.removeEventListener('rewardedSlotReady', onReady);
          pubads.removeEventListener('rewardedSlotGranted', onGranted);
          pubads.removeEventListener('rewardedSlotClosed', onClosed);
          pubads.removeEventListener('slotRenderEnded', onRender);
          gt.destroySlots([rewarded]);
          resolve(result);
        };
        const pubads = gt.pubads();
        const onReady = (e: RewardedEvent): void => {
          if (e.slot === rewarded) e.makeRewardedVisible?.();
        };
        let granted = false;
        const onGranted = (e: RewardedEvent): void => {
          if (e.slot === rewarded) granted = true;
        };
        const onClosed = (e: RewardedEvent): void => {
          if (e.slot === rewarded) finish(granted ? { status: 'granted' } : { status: 'closed' });
        };
        const onRender = (e: RewardedEvent & { isEmpty?: boolean }): void => {
          if (e.slot === rewarded && e.isEmpty) finish({ status: 'no_fill' });
        };
        pubads.addEventListener('rewardedSlotReady', onReady);
        pubads.addEventListener('rewardedSlotGranted', onGranted);
        pubads.addEventListener('rewardedSlotClosed', onClosed);
        pubads.addEventListener('slotRenderEnded', onRender);
        gt.enableServices();
        gt.display(rewarded);
      });
    });
  },
};
