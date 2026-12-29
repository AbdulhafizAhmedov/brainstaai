-- AlterTable
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "telegramId" BIGINT;

-- AlterTable
ALTER TABLE "verification_sessions" ADD COLUMN IF NOT EXISTS "telegramId" BIGINT;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "users_telegramId_key" ON "users"("telegramId");
