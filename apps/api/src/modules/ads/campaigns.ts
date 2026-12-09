import type { AdminAdCampaign, CreateAdCampaignBody, UpdateAdCampaignBody } from '@doc-truyen/shared';
import type { AdCampaign, Prisma, PrismaClient } from '@doc-truyen/db';
import { AppError, notFound } from '../../lib/errors.ts';
import { campaignStatus, isSafeTargetUrl, type AdsService } from './service.ts';

export function toAdminCampaign(c: AdCampaign, now: Date = new Date()): AdminAdCampaign {
  return {
    id: c.id,
    slotId: c.slotId,
    name: c.name,
    sponsor: c.sponsor,
    cta: c.cta,
    imageUrl: c.imageUrl,
    mobileImageUrl: c.mobileImageUrl,
    targetUrl: c.targetUrl,
    startsAt: c.startsAt?.toISOString() ?? null,
    endsAt: c.endsAt?.toISOString() ?? null,
    weight: c.weight,
    enabled: c.enabled,
    status: campaignStatus(c, now),
    createdAt: c.createdAt.toISOString(),
  };
}

type Merged = Pick<AdCampaign, 'targetUrl' | 'imageUrl' | 'sponsor' | 'startsAt' | 'endsAt'>;

/** Ràng buộc chéo mà JSON Schema không nói được. Kiểm tra trên bản ĐÃ GỘP (cũ + thay đổi). */
function assertCampaign(c: Merged): void {
  const bad = (message: string): never => {
    throw new AppError(400, 'INVALID_AD_CAMPAIGN', message);
  };
  if (!isSafeTargetUrl(c.targetUrl)) bad('Link đích phải là https:// và có tên miền, vd https://shop.vn/khuyen-mai');
  if (!c.imageUrl && !c.sponsor) bad('Cần ảnh banner hoặc tên nhà tài trợ');
  if (c.startsAt && c.endsAt && c.endsAt <= c.startsAt) bad('Ngày kết thúc phải sau ngày bắt đầu');
}

const toDate = (v: string | null | undefined): Date | null | undefined => (v === undefined ? undefined : v === null ? null : new Date(v));

/** Chiến dịch quảng cáo trực tiếp. Mọi thay đổi xóa cache slot để trang đọc thấy ngay. */
export function createCampaignsService(prisma: PrismaClient, ads: AdsService) {
  return {
    async get(id: string) {
      const c = await prisma.adCampaign.findUnique({ where: { id }, include: { slot: { select: { key: true, name: true } } } });
      if (!c) throw notFound('Chiến dịch');
      return c;
    },

    async create(slotId: string, body: CreateAdCampaignBody): Promise<AdminAdCampaign> {
      const slot = await prisma.adSlot.findUnique({ where: { id: slotId }, select: { format: true } });
      if (!slot) throw notFound('Vị trí quảng cáo');
      if (slot.format === 'REWARDED') throw new AppError(400, 'INVALID_AD_CAMPAIGN', 'Vị trí có thưởng không chạy quảng cáo trực tiếp');
      const data = {
        name: body.name.trim(),
        targetUrl: body.targetUrl,
        sponsor: body.sponsor ?? null,
        cta: body.cta ?? null,
        imageUrl: body.imageUrl ?? null,
        mobileImageUrl: body.mobileImageUrl ?? null,
        startsAt: toDate(body.startsAt) ?? null,
        endsAt: toDate(body.endsAt) ?? null,
        weight: body.weight ?? 1,
        enabled: body.enabled ?? true,
      };
      assertCampaign(data);
      const c = await prisma.adCampaign.create({ data: { ...data, slotId } });
      await ads.invalidateSlots();
      return toAdminCampaign(c);
    },

    async update(id: string, body: UpdateAdCampaignBody): Promise<AdminAdCampaign> {
      const old = await this.get(id);
      const data: Prisma.AdCampaignUpdateInput = {
        ...body,
        name: body.name?.trim(),
        startsAt: toDate(body.startsAt),
        endsAt: toDate(body.endsAt),
      };
      assertCampaign({
        targetUrl: body.targetUrl ?? old.targetUrl,
        imageUrl: body.imageUrl === undefined ? old.imageUrl : body.imageUrl,
        sponsor: body.sponsor === undefined ? old.sponsor : body.sponsor,
        startsAt: toDate(body.startsAt) === undefined ? old.startsAt : (toDate(body.startsAt) ?? null),
        endsAt: toDate(body.endsAt) === undefined ? old.endsAt : (toDate(body.endsAt) ?? null),
      });
      const c = await prisma.adCampaign.update({ where: { id }, data });
      await ads.invalidateSlots();
      return toAdminCampaign(c);
    },

    async remove(id: string): Promise<void> {
      await this.get(id);
      await prisma.adCampaign.delete({ where: { id } });
      await ads.invalidateSlots();
    },
  };
}

/** CSV cho nhà tài trợ. Có BOM để Excel đọc đúng tiếng Việt. Ô chữ được trích dẫn và chặn công thức (CSV injection). */
export function campaignCsv(name: string, rows: { date: string; impressions: number; clicks: number }[]): string {
  const cell = (v: string | number): string => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const ctr = (i: number, c: number): string => (i > 0 ? ((c / i) * 100).toFixed(2) + '%' : '');
  const lines = [[cell('Chiến dịch'), cell(name)].join(','), ['Ngày', 'Hiển thị', 'Nhấp', 'CTR'].map(cell).join(',')];
  let ti = 0;
  let tc = 0;
  for (const r of rows) {
    ti += r.impressions;
    tc += r.clicks;
    lines.push([cell(r.date), r.impressions, r.clicks, cell(ctr(r.impressions, r.clicks))].join(','));
  }
  lines.push([cell('Tổng'), ti, tc, cell(ctr(ti, tc))].join(','));
  return '﻿' + lines.join('\r\n') + '\r\n';
}
