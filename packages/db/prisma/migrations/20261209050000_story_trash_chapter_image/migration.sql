-- AlterTable
ALTER TABLE "Story" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Chapter" ADD COLUMN "headerImageUrl" TEXT;

-- CreateIndex
CREATE INDEX "Story_deletedAt_updatedAt_idx" ON "Story"("deletedAt", "updatedAt" DESC);

-- Truyện đã đăng trước đây chưa có ngày xuất bản: lấy ngày tạo (đã ở quá khứ nên không đổi trạng thái hiển thị)
UPDATE "Story" SET "publishedAt" = "createdAt" WHERE "publishState" = 'PUBLISHED' AND "publishedAt" IS NULL;
