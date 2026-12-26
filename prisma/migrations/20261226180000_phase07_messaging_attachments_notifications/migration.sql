-- Phase 07: Additive messaging idempotency/attachments, tenant-scoped notifications, and preference columns
-- Strictly additive & idempotent (zero dropped tables or columns; preserves 34-table RLS parity)

-- 1. Message idempotency key & private attachment metadata
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "clientMessageId" TEXT;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "attachmentKey" TEXT;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "attachmentMimeType" TEXT;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "attachmentSize" INTEGER;

CREATE INDEX IF NOT EXISTS "Message_attachmentKey_idx" ON "Message"("attachmentKey");

CREATE UNIQUE INDEX IF NOT EXISTS "Message_conv_sender_clientMsgId_key"
  ON "Message"("conversationId", "senderId", "clientMessageId")
  WHERE "clientMessageId" IS NOT NULL;

-- 2. StoredFile conversation & message binding for private chat attachments
ALTER TABLE "StoredFile" ADD COLUMN IF NOT EXISTS "conversationId" TEXT;
ALTER TABLE "StoredFile" ADD COLUMN IF NOT EXISTS "messageId" TEXT;

CREATE INDEX IF NOT EXISTS "StoredFile_conversationId_idx" ON "StoredFile"("conversationId");
CREATE INDEX IF NOT EXISTS "StoredFile_messageId_idx" ON "StoredFile"("messageId");

-- 3. Notification tenant scoping column & index
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "collegeId" TEXT;

CREATE INDEX IF NOT EXISTS "Notification_collegeId_idx" ON "Notification"("collegeId");
CREATE INDEX IF NOT EXISTS "Notification_userId_collegeId_isRead_createdAt_idx"
  ON "Notification"("userId", "collegeId", "isRead", "createdAt");

-- 4. NotificationPreference membership email & Web Push master toggle
ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "emailMembership" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "pushEnabled" BOOLEAN NOT NULL DEFAULT true;
