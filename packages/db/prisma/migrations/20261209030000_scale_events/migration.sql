-- contentHtml không được đọc ở đâu (trang đọc render từ contentText rồi cache Redis): bỏ bản lưu thứ hai.
ALTER TABLE "Chapter" DROP COLUMN "contentHtml";

-- ReadingHistory: chapterNumber -> chapterId. Backfill trước khi bỏ cột cũ để không mất tiến độ đọc.
ALTER TABLE "ReadingHistory" ADD COLUMN "chapterId" TEXT;
UPDATE "ReadingHistory" rh SET "chapterId" = c."id"
  FROM "Chapter" c WHERE c."storyId" = rh."storyId" AND c."number" = rh."chapterNumber";
ALTER TABLE "ReadingHistory" DROP COLUMN "chapterNumber";

-- CreateTable
CREATE TABLE "ChapterViewDaily" (
    "date" DATE NOT NULL,
    "chapterId" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ChapterViewDaily_pkey" PRIMARY KEY ("chapterId","date")
);

-- CreateTable
CREATE TABLE "AdStatDaily" (
    "date" DATE NOT NULL,
    "slotKey" TEXT NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AdStatDaily_pkey" PRIMARY KEY ("date","slotKey")
);

-- CreateTable
CREATE TABLE "UnlockStatDaily" (
    "date" DATE NOT NULL,
    "granted" INTEGER NOT NULL DEFAULT 0,
    "noFill" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "UnlockStatDaily_pkey" PRIMARY KEY ("date")
);

-- CreateIndex
CREATE INDEX "ChapterViewDaily_storyId_date_idx" ON "ChapterViewDaily"("storyId", "date");

-- CreateIndex
CREATE INDEX "ChapterViewDaily_date_idx" ON "ChapterViewDaily"("date");

-- CreateIndex
CREATE INDEX "ChapterUnlock_expiresAt_idx" ON "ChapterUnlock"("expiresAt");

-- CreateIndex
CREATE INDEX "ReadingHistory_chapterId_idx" ON "ReadingHistory"("chapterId");

-- AddForeignKey
ALTER TABLE "ReadingHistory" ADD CONSTRAINT "ReadingHistory_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

