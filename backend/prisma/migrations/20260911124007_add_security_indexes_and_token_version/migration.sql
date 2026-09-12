-- AlterTable
ALTER TABLE "users" ADD COLUMN     "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "verification_sessions" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "verification_sessions_phoneNumber_expiresAt_idx" ON "verification_sessions"("phoneNumber", "expiresAt");

-- CreateIndex
CREATE INDEX "words_userId_createdAt_idx" ON "words"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "words_userId_stage_nextReviewAt_idx" ON "words"("userId", "stage", "nextReviewAt");
