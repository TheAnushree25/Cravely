-- 0003 hardening
--
-- Adds only: no table or column is dropped, so the previous release keeps working on
-- this schema if it has to be put back. All times are written in UTC, whatever the time
-- zone of the database server.

-- One answer per order. Where an order already has several, the newest keeps the order and
-- the older ones stay in the inbox as general feedback.
UPDATE "Feedback" f
SET "orderId" = NULL
WHERE f."orderId" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "Feedback" n
    WHERE n."orderId" = f."orderId"
      AND (n."createdAt" > f."createdAt" OR (n."createdAt" = f."createdAt" AND n."id" > f."id"))
  );

-- DropIndex
DROP INDEX "Feedback_orderId_idx";

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "aiCopyOn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "aiImagesOn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "contactEmail" TEXT,
ADD COLUMN     "contactPhone" TEXT,
ADD COLUMN     "dineInOn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "pickupOn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "qrOn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "settingsRev" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "theme" TEXT NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "Branch" ADD COLUMN     "dineInOn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "pickupOn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "printPrefs" TEXT NOT NULL DEFAULT '{}',
ADD COLUMN     "settingsRev" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "BranchItem" ADD COLUMN     "listed" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "profileRev" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "StaffInvite" ADD COLUMN     "revokedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SocialPost" ADD COLUMN     "reviewNote" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "shiftId" TEXT;

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "requestKey" TEXT;

-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "requestId" TEXT,
ADD COLUMN     "tenantId" TEXT;

-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "addOns" TEXT NOT NULL DEFAULT '[]',
ADD COLUMN     "annualPrice" INTEGER,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "addOns" TEXT NOT NULL DEFAULT '[]',
ADD COLUMN     "cycle" TEXT NOT NULL DEFAULT 'monthly',
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "RevenueMove" ADD COLUMN     "sourceKey" TEXT;

-- AlterTable
ALTER TABLE "PlatformPayment" ADD COLUMN     "actorRole" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "sourceRef" TEXT;

-- AlterTable
ALTER TABLE "LeadNote" ADD COLUMN     "authorId" TEXT,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'note';

-- AlterTable
ALTER TABLE "TicketMessage" ADD COLUMN     "authorId" TEXT,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'message';

-- AlterTable
ALTER TABLE "Announcement" ADD COLUMN     "cancelledBy" TEXT,
ADD COLUMN     "reachCafes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "reachUsers" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "requestId" TEXT;

-- AlterTable
ALTER TABLE "OutboxEvent" ADD COLUMN     "failedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "PaymentAttempt" ADD COLUMN     "capturedAt" TIMESTAMP(3),
ADD COLUMN     "providerPaymentId" TEXT;

-- AlterTable
ALTER TABLE "HealthProbe" ADD COLUMN     "ms" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "ImportPreview" ADD COLUMN     "outcome" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "TillAdjustment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "shiftId" TEXT,
    "orderId" TEXT,
    "date" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'cash',
    "amountPaise" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "approverId" TEXT,
    "approverName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TillAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanRevision" (
    "id" TEXT NOT NULL,
    "planCode" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "annualPrice" INTEGER,
    "maxBranches" INTEGER,
    "maxStaff" INTEGER,
    "features" TEXT NOT NULL DEFAULT '[]',
    "addOns" TEXT NOT NULL DEFAULT '[]',
    "note" TEXT NOT NULL DEFAULT '',
    "effectiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementTarget" (
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "AnnouncementTarget_pkey" PRIMARY KEY ("announcementId","userId")
);

-- CreateTable
CREATE TABLE "RateWindow" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "resetMs" BIGINT NOT NULL,

    CONSTRAINT "RateWindow_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "TillAdjustment_branchId_date_idx" ON "TillAdjustment"("branchId", "date");

-- CreateIndex
CREATE INDEX "TillAdjustment_shiftId_idx" ON "TillAdjustment"("shiftId");

-- CreateIndex
CREATE INDEX "TillAdjustment_orderId_idx" ON "TillAdjustment"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "PlanRevision_planCode_version_key" ON "PlanRevision"("planCode", "version");

-- CreateIndex
CREATE INDEX "AnnouncementTarget_userId_idx" ON "AnnouncementTarget"("userId");

-- CreateIndex
CREATE INDEX "RateWindow_resetMs_idx" ON "RateWindow"("resetMs");

-- CreateIndex
CREATE UNIQUE INDEX "Feedback_orderId_key" ON "Feedback"("orderId");

-- CreateIndex
CREATE INDEX "Feedback_tenantId_createdAt_idx" ON "Feedback"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "User_tenantId_role_idx" ON "User"("tenantId", "role");

-- CreateIndex
CREATE INDEX "Order_tenantId_paidAt_idx" ON "Order"("tenantId", "paidAt");

-- CreateIndex
CREATE INDEX "Order_userId_createdAt_idx" ON "Order"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_shiftId_idx" ON "Order"("shiftId");

-- CreateIndex
CREATE UNIQUE INDEX "Campaign_requestKey_key" ON "Campaign"("requestKey");

-- CreateIndex
CREATE INDEX "Message_tenantId_createdAt_idx" ON "Message"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_tenantId_createdAt_idx" ON "AuditLog"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RevenueMove_sourceKey_key" ON "RevenueMove"("sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_sourceRef_key" ON "Lead"("sourceRef");

-- CreateIndex
CREATE UNIQUE INDEX "Announcement_requestId_key" ON "Announcement"("requestId");

-- AddForeignKey
ALTER TABLE "TillAdjustment" ADD CONSTRAINT "TillAdjustment_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "TillShift"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementTarget" ADD CONSTRAINT "AnnouncementTarget_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Rules the database itself enforces (Prisma can't describe partial indexes)
-- ---------------------------------------------------------------------------

-- One open till per outlet. Should an outlet already have several open, the newest stays
-- open and the older ones are closed with a note.
UPDATE "TillShift" t
SET "closedAt" = (now() AT TIME ZONE 'UTC'),
    "note" = LEFT(TRIM(t."note" || ' Closed automatically: a newer shift was open.'), 200)
WHERE t."closedAt" IS NULL
  AND EXISTS (
    SELECT 1 FROM "TillShift" n
    WHERE n."branchId" = t."branchId" AND n."closedAt" IS NULL
      AND (n."openedAt" > t."openedAt" OR (n."openedAt" = t."openedAt" AND n."id" > t."id"))
  );
CREATE UNIQUE INDEX "TillShift_one_open_per_branch" ON "TillShift"("branchId") WHERE "closedAt" IS NULL;

-- A payment reference is recorded once per invoice.
UPDATE "PlatformPayment" p
SET "reference" = p."reference" || ' (' || p."id" || ')'
WHERE p."reference" <> ''
  AND EXISTS (
    SELECT 1 FROM "PlatformPayment" o
    WHERE o."invoiceId" = p."invoiceId" AND o."method" = p."method" AND o."reference" = p."reference" AND o."id" < p."id"
  );
CREATE UNIQUE INDEX "PlatformPayment_invoice_method_reference_key" ON "PlatformPayment"("invoiceId", "method", "reference") WHERE "reference" <> '';

-- One platform account per email address (the normal rule counts an empty café as
-- different every time, so it never applied to them).
CREATE UNIQUE INDEX "User_platform_email_key" ON "User"(lower("email")) WHERE "tenantId" IS NULL;

-- ---------------------------------------------------------------------------
-- Bringing existing rows in line
-- ---------------------------------------------------------------------------

-- Platform accounts from before there were roles. From here on "no role" means no access.
UPDATE "User" SET "platformRole" = 'owner' WHERE "role" = 'superadmin' AND "platformRole" IS NULL;

-- Invitation links used to be stored readable. Those still valid keep working, but only
-- their fingerprint is kept.
INSERT INTO "StaffInvite" ("id", "userId", "tokenHash", "expiresAt", "createdAt")
SELECT 'inv_' || md5("id" || "inviteToken"), "id", encode(sha256(convert_to("inviteToken", 'UTF8')), 'hex'), "inviteExpires", (now() AT TIME ZONE 'UTC')
FROM "User"
WHERE "inviteToken" IS NOT NULL AND "inviteExpires" > (now() AT TIME ZONE 'UTC')
ON CONFLICT DO NOTHING;
UPDATE "User" SET "inviteToken" = NULL, "inviteExpires" = NULL WHERE "inviteToken" IS NOT NULL OR "inviteExpires" IS NOT NULL;

-- Opening balances, so a guest's points always add up to what their history says.
INSERT INTO "PointsEntry" ("id", "tenantId", "userId", "delta", "reason", "createdAt")
SELECT 'open_' || u."id", u."tenantId", u."id", u."points" - COALESCE(l."total", 0), 'opening', (now() AT TIME ZONE 'UTC')
FROM "User" u
LEFT JOIN (SELECT "userId", SUM("delta")::int AS "total" FROM "PointsEntry" GROUP BY "userId") l ON l."userId" = u."id"
WHERE u."tenantId" IS NOT NULL AND u."points" <> COALESCE(l."total", 0)
ON CONFLICT DO NOTHING;

-- Orders from before outlets and payment times were kept. Reports go by both.
UPDATE "Order" o SET "branchId" = b."id"
FROM (SELECT DISTINCT ON ("tenantId") "tenantId", "id" FROM "Branch" WHERE NOT "archived" ORDER BY "tenantId", "sort", "createdAt") b
WHERE o."branchId" IS NULL AND o."tenantId" = b."tenantId";
UPDATE "Order" SET "paidAt" = "createdAt" WHERE "paymentStatus" = 'paid' AND "paidAt" IS NULL;

-- Till payments belong to the shift they were taken in.
UPDATE "Order" o SET "shiftId" = s."id"
FROM "TillShift" s
WHERE o."shiftId" IS NULL AND o."paymentStatus" = 'paid' AND o."branchId" = s."branchId"
  AND (o."source" = 'pos' OR o."payment" = 'counter')
  AND o."paidAt" >= s."openedAt" AND o."paidAt" <= COALESCE(s."closedAt", (now() AT TIME ZONE 'UTC'));

-- A voided bill used to look like any cancelled order. It now keeps its place among the
-- sales of its day, and the void is a line of its own on the day it happened.
UPDATE "Order" SET "voidedAt" = "cancelledAt", "voidReason" = COALESCE("voidReason", "cancelReason")
WHERE "source" = 'pos' AND "status" = 'cancelled' AND "paymentStatus" = 'paid' AND "voidedAt" IS NULL AND "cancelledAt" IS NOT NULL;
INSERT INTO "TillAdjustment" ("id", "tenantId", "branchId", "shiftId", "orderId", "date", "kind", "method", "amountPaise", "reason", "actorId", "actorName", "createdAt")
SELECT 'void_' || o."id", o."tenantId", o."branchId",
  (SELECT s."id" FROM "TillShift" s WHERE s."branchId" = o."branchId" AND o."voidedAt" >= s."openedAt" AND o."voidedAt" <= COALESCE(s."closedAt", (now() AT TIME ZONE 'UTC')) ORDER BY s."openedAt" DESC LIMIT 1),
  o."id", to_char(o."voidedAt" + interval '330 minutes', 'YYYY-MM-DD'), 'void', COALESCE(o."paymentMethod", 'cash'),
  -COALESCE(o."totalPaise", o."total" * 100), COALESCE(NULLIF(o."voidReason", ''), 'Voided'),
  COALESCE(o."voidedBy", 'system'), COALESCE(u."name", u."email", 'System'), o."voidedAt"
FROM "Order" o LEFT JOIN "User" u ON u."id" = o."voidedBy"
WHERE o."source" = 'pos' AND o."voidedAt" IS NOT NULL AND o."paymentStatus" = 'paid' AND o."branchId" IS NOT NULL AND o."tenantId" IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");
