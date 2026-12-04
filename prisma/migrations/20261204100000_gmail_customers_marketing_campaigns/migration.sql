ALTER TABLE "gmail_notifications" ADD COLUMN "customerId" TEXT;
ALTER TABLE "gmail_notifications" ADD CONSTRAINT "gmail_notifications_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "gmail_notifications_userId_threadId_idx" ON "gmail_notifications"("userId", "threadId");

CREATE TABLE "marketing_campaigns" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    CONSTRAINT "marketing_campaigns_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "marketing_campaigns_createdAt_idx" ON "marketing_campaigns"("createdAt");
ALTER TABLE "email_outbox" ADD COLUMN "campaignId" TEXT;
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_campaignId_fkey"
    FOREIGN KEY ("campaignId") REFERENCES "marketing_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "email_outbox_campaignId_status_idx" ON "email_outbox"("campaignId", "status");
