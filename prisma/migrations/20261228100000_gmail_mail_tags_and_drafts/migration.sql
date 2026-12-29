-- Additive only: the running version ignores these columns and this table.
ALTER TABLE "gmail_connections" ADD COLUMN "autoPrepareDrafts" BOOLEAN;
ALTER TABLE "gmail_notifications" ADD COLUMN "category" TEXT;
ALTER TABLE "gmail_notifications" ADD COLUMN "categorySetByUser" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "gmail_notifications_userId_category_receivedAt_idx" ON "gmail_notifications"("userId", "category", "receivedAt");

CREATE TABLE "gmail_draft_preparations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "result" JSONB,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "leaseUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "gmail_draft_preparations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "gmail_draft_preparations_userId_threadId_kind_key" ON "gmail_draft_preparations"("userId", "threadId", "kind");
ALTER TABLE "gmail_draft_preparations" ADD CONSTRAINT "gmail_draft_preparations_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "gmail_connections"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "gmail_draft_preparations" ADD CONSTRAINT "gmail_draft_preparations_notificationId_fkey"
    FOREIGN KEY ("notificationId") REFERENCES "gmail_notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;
