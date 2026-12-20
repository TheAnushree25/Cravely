-- AlterTable
ALTER TABLE "Branch" ADD COLUMN     "archived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "etaUncertaintyMins" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "handoffMins" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "invoicePrefix" TEXT,
ADD COLUMN     "invoiceSeq" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "invoiceYear" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "BranchItem" ADD COLUMN     "priceOverridePaise" INTEGER;

-- AlterTable
ALTER TABLE "Item" ADD COLUMN     "pricePaise" INTEGER;

-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "consent" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "tenantId" TEXT,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "cgstPaise" INTEGER,
ADD COLUMN     "discountPaise" INTEGER,
ADD COLUMN     "etaHighAt" TIMESTAMP(3),
ADD COLUMN     "etaLowAt" TIMESTAMP(3),
ADD COLUMN     "etaOverrideUntil" TIMESTAMP(3),
ADD COLUMN     "etaSource" TEXT,
ADD COLUMN     "etaUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "loyaltyDiscountPaise" INTEGER,
ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "pricingVersion" TEXT NOT NULL DEFAULT 'atlas-v1',
ADD COLUMN     "refundAmount" INTEGER,
ADD COLUMN     "refundAt" TIMESTAMP(3),
ADD COLUMN     "rewardPaise" INTEGER,
ADD COLUMN     "sgstPaise" INTEGER,
ADD COLUMN     "subtotalPaise" INTEGER,
ADD COLUMN     "taxPaise" INTEGER,
ADD COLUMN     "totalPaise" INTEGER,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "prepSecondsSnapshot" INTEGER,
ADD COLUMN     "unitPaise" INTEGER;

-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "pricePaise" INTEGER;

-- AlterTable
ALTER TABLE "PlatformInvoice" ADD COLUMN     "amountPaise" INTEGER,
ADD COLUMN     "billTo" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "instructions" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "issuer" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "paidPaise" INTEGER,
ADD COLUMN     "taxPaise" INTEGER,
ADD COLUMN     "totalPaise" INTEGER;

-- AlterTable
ALTER TABLE "PlatformPayment" ADD COLUMN     "amountPaise" INTEGER,
ADD COLUMN     "idempotencyKey" TEXT;

-- AlterTable
ALTER TABLE "Reward" ADD COLUMN     "amountPaise" INTEGER;

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "pricePaise" INTEGER;

-- AlterTable
ALTER TABLE "Table" ADD COLUMN     "bindingEpoch" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "legacyQrAllowed" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "qrCode" TEXT,
ADD COLUMN     "qrVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "rotatedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TillShift" ADD COLUMN     "openingFloatPaise" INTEGER;

-- CreateTable
CREATE TABLE "TableBinding" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "qrVersion" INTEGER NOT NULL,
    "bindingEpoch" INTEGER NOT NULL,
    "contextVersion" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TableBinding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cart" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "deviceKey" TEXT NOT NULL,
    "userId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "fulfilment" TEXT NOT NULL DEFAULT 'dinein',
    "note" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartLine" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "size" TEXT NOT NULL DEFAULT 'Regular',
    "milk" TEXT NOT NULL DEFAULT '',
    "qty" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "CartLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quote" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "cartVersion" INTEGER NOT NULL,
    "actorKey" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "totalPaise" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MutationKey" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "scope" TEXT NOT NULL,
    "actorKey" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "outcome" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MutationKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "cause" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" TEXT NOT NULL DEFAULT '{}',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "leaseUntil" TIMESTAMP(3),
    "nextRunAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "lastError" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAttempt" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'razorpay',
    "providerOrderId" TEXT,
    "amountPaise" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "provider" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "orderId" TEXT,
    "payloadRef" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderReservation" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,
    "state" TEXT NOT NULL DEFAULT 'held',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderGrant" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT,
    "type" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT,
    "publicPayload" TEXT NOT NULL DEFAULT '{}',

    CONSTRAINT "OrderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackChallenge" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL DEFAULT '',
    "codeHash" TEXT NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'track',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PointsEntry" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orderId" TEXT,
    "delta" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PointsEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReleaseSwitch" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "branchId" TEXT,
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReleaseSwitch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantRollup" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "gmvPaise" INTEGER NOT NULL DEFAULT 0,
    "orders" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantRollup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HealthProbe" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HealthProbe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportPreview" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "mapping" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportPreview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TableBinding_tokenHash_key" ON "TableBinding"("tokenHash");

-- CreateIndex
CREATE INDEX "TableBinding_tokenHash_idx" ON "TableBinding"("tokenHash");

-- CreateIndex
CREATE INDEX "TableBinding_expiresAt_idx" ON "TableBinding"("expiresAt");

-- CreateIndex
CREATE INDEX "TableBinding_tableId_revokedAt_idx" ON "TableBinding"("tableId", "revokedAt");

-- CreateIndex
CREATE INDEX "Cart_userId_idx" ON "Cart"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Cart_tenantId_branchId_deviceKey_key" ON "Cart"("tenantId", "branchId", "deviceKey");

-- CreateIndex
CREATE UNIQUE INDEX "CartLine_cartId_itemId_size_milk_key" ON "CartLine"("cartId", "itemId", "size", "milk");

-- CreateIndex
CREATE INDEX "Quote_tenantId_expiresAt_idx" ON "Quote"("tenantId", "expiresAt");

-- CreateIndex
CREATE INDEX "MutationKey_expiresAt_idx" ON "MutationKey"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "MutationKey_scope_actorKey_operation_key_key" ON "MutationKey"("scope", "actorKey", "operation", "key");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEvent_cause_key" ON "OutboxEvent"("cause");

-- CreateIndex
CREATE INDEX "OutboxEvent_completedAt_nextRunAt_idx" ON "OutboxEvent"("completedAt", "nextRunAt");

-- CreateIndex
CREATE INDEX "PaymentAttempt_orderId_status_idx" ON "PaymentAttempt"("orderId", "status");

-- CreateIndex
CREATE INDEX "PaymentAttempt_providerOrderId_idx" ON "PaymentAttempt"("providerOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentEvent_provider_eventId_key" ON "PaymentEvent"("provider", "eventId");

-- CreateIndex
CREATE INDEX "OrderReservation_orderId_state_idx" ON "OrderReservation"("orderId", "state");

-- CreateIndex
CREATE INDEX "OrderGrant_tokenHash_purpose_idx" ON "OrderGrant"("tokenHash", "purpose");

-- CreateIndex
CREATE INDEX "OrderGrant_orderId_purpose_idx" ON "OrderGrant"("orderId", "purpose");

-- CreateIndex
CREATE INDEX "OrderEvent_tenantId_occurredAt_idx" ON "OrderEvent"("tenantId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "OrderEvent_orderId_version_key" ON "OrderEvent"("orderId", "version");

-- CreateIndex
CREATE INDEX "TrackChallenge_tenantId_phone_expiresAt_idx" ON "TrackChallenge"("tenantId", "phone", "expiresAt");

-- CreateIndex
CREATE INDEX "PointsEntry_tenantId_userId_createdAt_idx" ON "PointsEntry"("tenantId", "userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReleaseSwitch_tenantId_branchId_key_key" ON "ReleaseSwitch"("tenantId", "branchId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "TenantRollup_tenantId_date_key" ON "TenantRollup"("tenantId", "date");

-- CreateIndex
CREATE INDEX "HealthProbe_name_createdAt_idx" ON "HealthProbe"("name", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Table_qrCode_key" ON "Table"("qrCode");

-- CreateIndex
CREATE INDEX "Table_qrCode_idx" ON "Table"("qrCode");

-- AddForeignKey
ALTER TABLE "TableBinding" ADD CONSTRAINT "TableBinding_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TableBinding" ADD CONSTRAINT "TableBinding_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TableBinding" ADD CONSTRAINT "TableBinding_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "Table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartLine" ADD CONSTRAINT "CartLine_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MutationKey" ADD CONSTRAINT "MutationKey_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboxEvent" ADD CONSTRAINT "OutboxEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderReservation" ADD CONSTRAINT "OrderReservation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderGrant" ADD CONSTRAINT "OrderGrant_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderGrant" ADD CONSTRAINT "OrderGrant_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReleaseSwitch" ADD CONSTRAINT "ReleaseSwitch_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

