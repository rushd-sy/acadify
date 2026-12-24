-- CreateTable
CREATE TABLE "TelegramConnection" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "telegramUserId" TEXT NOT NULL,
    "telegramChatId" TEXT NOT NULL,
    "telegramUsername" TEXT,
    "telegramFirstName" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3),
    "updatedBy" INTEGER,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "TelegramConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelegramLinkToken" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3),
    "updatedBy" INTEGER,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "TelegramLinkToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TelegramConnection_userId_archivedAt_idx" ON "TelegramConnection"("userId", "archivedAt");

-- CreateIndex
CREATE INDEX "TelegramConnection_telegramUserId_archivedAt_idx" ON "TelegramConnection"("telegramUserId", "archivedAt");

-- Active-only unique indexes:
-- 1) At most one active Telegram connection per Acadify user.
-- 2) A Telegram account cannot be actively linked to multiple Acadify accounts,
--    while archived rows remain intact after disconnect/reconnect.
CREATE UNIQUE INDEX "TelegramConnection_userId_active_key"
ON "TelegramConnection"("userId")
WHERE "archivedAt" IS NULL;

CREATE UNIQUE INDEX "TelegramConnection_telegramUserId_active_key"
ON "TelegramConnection"("telegramUserId")
WHERE "archivedAt" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "TelegramLinkToken_tokenHash_key" ON "TelegramLinkToken"("tokenHash");

-- CreateIndex
CREATE INDEX "TelegramLinkToken_userId_archivedAt_consumedAt_idx" ON "TelegramLinkToken"("userId", "archivedAt", "consumedAt");

-- CreateIndex
CREATE INDEX "TelegramLinkToken_expiresAt_idx" ON "TelegramLinkToken"("expiresAt");

-- AddForeignKey
ALTER TABLE "TelegramConnection" ADD CONSTRAINT "TelegramConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TelegramLinkToken" ADD CONSTRAINT "TelegramLinkToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
