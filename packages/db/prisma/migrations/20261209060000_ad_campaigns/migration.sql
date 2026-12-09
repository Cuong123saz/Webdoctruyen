-- CreateTable
CREATE TABLE "AdCampaign" (
    "id" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sponsor" TEXT,
    "cta" TEXT,
    "imageUrl" TEXT,
    "mobileImageUrl" TEXT,
    "targetUrl" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "weight" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdCampaignStatDaily" (
    "date" DATE NOT NULL,
    "campaignId" TEXT NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AdCampaignStatDaily_pkey" PRIMARY KEY ("campaignId","date")
);

-- CreateIndex
CREATE INDEX "AdCampaign_slotId_idx" ON "AdCampaign"("slotId");

-- AddForeignKey
ALTER TABLE "AdCampaign" ADD CONSTRAINT "AdCampaign_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "AdSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Chuyển quảng cáo trực tiếp đang lưu trong AdSlot.config (PR 3) thành chiến dịch đầu tiên của vị trí đó.
INSERT INTO "AdCampaign" ("id", "slotId", "name", "sponsor", "cta", "imageUrl", "targetUrl", "updatedAt")
SELECT 'mig_' || "id", "id", COALESCE("config"->>'sponsor', "name"), "config"->>'sponsor', "config"->>'cta', "config"->>'imageUrl', "config"->>'targetUrl', CURRENT_TIMESTAMP
FROM "AdSlot"
WHERE "config"->>'source' = 'direct' AND "config"->>'targetUrl' IS NOT NULL;

UPDATE "AdSlot" SET "config" = "config" - 'imageUrl' - 'targetUrl' WHERE "config" ? 'targetUrl' OR "config" ? 'imageUrl';
