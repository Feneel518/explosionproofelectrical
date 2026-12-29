-- A user can connect several mailboxes. Until now each user had at most one, so all existing mail,
-- links and readings belong to it. Nothing is deleted. Deploy the matching version straight after this:
-- the previous version cannot import new mail once these keys have changed.

-- DropForeignKey
ALTER TABLE "gmail_notifications" DROP CONSTRAINT "gmail_notifications_userId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_conversation_caches" DROP CONSTRAINT "gmail_conversation_caches_userId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_pdf_imports" DROP CONSTRAINT "gmail_pdf_imports_userId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_draft_preparations" DROP CONSTRAINT "gmail_draft_preparations_userId_fkey";

-- DropForeignKey
ALTER TABLE "gmail_thread_links" DROP CONSTRAINT "gmail_thread_links_userId_fkey";

-- DropIndex
DROP INDEX "gmail_notifications_userId_messageId_key";

-- DropIndex
DROP INDEX "gmail_conversation_caches_userId_threadId_key";

-- DropIndex
DROP INDEX "gmail_pdf_imports_userId_messageId_partId_key";

-- DropIndex
DROP INDEX "gmail_draft_preparations_userId_threadId_kind_key";

-- DropIndex
DROP INDEX "gmail_thread_links_userId_threadId_quotationId_key";

-- DropIndex
DROP INDEX "gmail_thread_links_userId_threadId_salesOrderId_key";

-- AlterTable
ALTER TABLE "gmail_connections" DROP CONSTRAINT "gmail_connections_pkey", ADD COLUMN "id" TEXT;
UPDATE "gmail_connections" SET "id" = gen_random_uuid()::text;
ALTER TABLE "gmail_connections" ALTER COLUMN "id" SET NOT NULL, ADD CONSTRAINT "gmail_connections_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "gmail_notifications" ADD COLUMN "connectionId" TEXT;
UPDATE "gmail_notifications" AS child SET "connectionId" = mailbox."id" FROM "gmail_connections" AS mailbox WHERE mailbox."userId" = child."userId";
ALTER TABLE "gmail_notifications" ALTER COLUMN "connectionId" SET NOT NULL;

-- AlterTable
ALTER TABLE "gmail_conversation_caches" ADD COLUMN "connectionId" TEXT;
UPDATE "gmail_conversation_caches" AS child SET "connectionId" = mailbox."id" FROM "gmail_connections" AS mailbox WHERE mailbox."userId" = child."userId";
ALTER TABLE "gmail_conversation_caches" ALTER COLUMN "connectionId" SET NOT NULL;

-- AlterTable
ALTER TABLE "gmail_pdf_imports" ADD COLUMN "connectionId" TEXT;
UPDATE "gmail_pdf_imports" AS child SET "connectionId" = mailbox."id" FROM "gmail_connections" AS mailbox WHERE mailbox."userId" = child."userId";
ALTER TABLE "gmail_pdf_imports" ALTER COLUMN "connectionId" SET NOT NULL;

-- AlterTable
ALTER TABLE "gmail_draft_preparations" ADD COLUMN "connectionId" TEXT;
UPDATE "gmail_draft_preparations" AS child SET "connectionId" = mailbox."id" FROM "gmail_connections" AS mailbox WHERE mailbox."userId" = child."userId";
ALTER TABLE "gmail_draft_preparations" ALTER COLUMN "connectionId" SET NOT NULL;

-- AlterTable
ALTER TABLE "gmail_thread_links" ADD COLUMN "connectionId" TEXT;
UPDATE "gmail_thread_links" AS child SET "connectionId" = mailbox."id" FROM "gmail_connections" AS mailbox WHERE mailbox."userId" = child."userId";
ALTER TABLE "gmail_thread_links" ALTER COLUMN "connectionId" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "gmail_connections_userId_email_key" ON "gmail_connections"("userId", "email");

-- CreateIndex
CREATE INDEX "gmail_notifications_connectionId_receivedAt_idx" ON "gmail_notifications"("connectionId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "gmail_notifications_connectionId_messageId_key" ON "gmail_notifications"("connectionId", "messageId");

-- CreateIndex
CREATE UNIQUE INDEX "gmail_conversation_caches_connectionId_threadId_key" ON "gmail_conversation_caches"("connectionId", "threadId");

-- CreateIndex
CREATE UNIQUE INDEX "gmail_pdf_imports_connectionId_messageId_partId_key" ON "gmail_pdf_imports"("connectionId", "messageId", "partId");

-- CreateIndex
CREATE UNIQUE INDEX "gmail_draft_preparations_connectionId_threadId_kind_key" ON "gmail_draft_preparations"("connectionId", "threadId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "gmail_thread_links_connectionId_threadId_quotationId_key" ON "gmail_thread_links"("connectionId", "threadId", "quotationId");

-- CreateIndex
CREATE UNIQUE INDEX "gmail_thread_links_connectionId_threadId_salesOrderId_key" ON "gmail_thread_links"("connectionId", "threadId", "salesOrderId");

-- AddForeignKey
ALTER TABLE "gmail_notifications" ADD CONSTRAINT "gmail_notifications_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "gmail_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_conversation_caches" ADD CONSTRAINT "gmail_conversation_caches_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "gmail_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_pdf_imports" ADD CONSTRAINT "gmail_pdf_imports_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "gmail_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_draft_preparations" ADD CONSTRAINT "gmail_draft_preparations_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "gmail_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gmail_thread_links" ADD CONSTRAINT "gmail_thread_links_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "gmail_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
