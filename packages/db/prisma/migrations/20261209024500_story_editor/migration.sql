-- AlterTable
ALTER TABLE "Story" ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "skipIntro" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "youtubeAudioUrl" TEXT;

-- CreateTable
CREATE TABLE "StorySlugAlias" (
    "slug" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StorySlugAlias_pkey" PRIMARY KEY ("slug")
);

-- CreateIndex
CREATE INDEX "StorySlugAlias_storyId_idx" ON "StorySlugAlias"("storyId");

-- AddForeignKey
ALTER TABLE "StorySlugAlias" ADD CONSTRAINT "StorySlugAlias_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

