BEGIN;
-- CreateEnum
CREATE TYPE "BisuRelationshipStage" AS ENUM ('ATTRACT', 'CONNECT', 'UNDERSTAND', 'DELIGHT', 'WIN', 'CONVERT', 'RETAIN');

-- CreateEnum
CREATE TYPE "BisuInterestEvidence" AS ENUM ('DECLARED', 'INFERRED');

-- CreateTable
CREATE TABLE "BisuPerson" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "displayName" TEXT,
    "ownerId" TEXT,
    "stage" "BisuRelationshipStage" NOT NULL DEFAULT 'CONNECT',
    "stageSince" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BisuPerson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BisuPersonInterest" (
    "companyId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "interest" TEXT NOT NULL,
    "evidence" "BisuInterestEvidence" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BisuPersonInterest_pkey" PRIMARY KEY ("companyId","personId","interest")
);

-- CreateTable
CREATE TABLE "BisuChannelIdentity" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "accountScope" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BisuChannelIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BisuRelationshipEvent" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "detail" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BisuRelationshipEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BisuInstagramAccount" (
    "companyId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "authorizedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastInbound" TIMESTAMP(3),

    CONSTRAINT "BisuInstagramAccount_pkey" PRIMARY KEY ("companyId")
);

-- CreateTable
CREATE TABLE "BisuInstagramGrant" (
    "digest" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BisuInstagramGrant_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "BisuInstagramInbox" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "messageKey" TEXT NOT NULL,
    "senderId" TEXT,
    "text" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "BisuInstagramInbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BisuOpportunity" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "interest" TEXT NOT NULL,
    "nextAction" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "campaign" TEXT,
    "orderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BisuOpportunity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BisuPerson_companyId_stage_idx" ON "BisuPerson"("companyId", "stage");

-- CreateIndex
CREATE INDEX "BisuPerson_companyId_ownerId_idx" ON "BisuPerson"("companyId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "BisuPerson_companyId_id_key" ON "BisuPerson"("companyId", "id");

-- CreateIndex
CREATE INDEX "BisuChannelIdentity_companyId_personId_idx" ON "BisuChannelIdentity"("companyId", "personId");

-- CreateIndex
CREATE UNIQUE INDEX "BisuChannelIdentity_companyId_channel_accountScope_external_key" ON "BisuChannelIdentity"("companyId", "channel", "accountScope", "externalId");

-- CreateIndex
CREATE INDEX "BisuRelationshipEvent_companyId_personId_createdAt_idx" ON "BisuRelationshipEvent"("companyId", "personId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BisuInstagramAccount_accountId_key" ON "BisuInstagramAccount"("accountId");

-- CreateIndex
CREATE INDEX "BisuInstagramGrant_expiresAt_idx" ON "BisuInstagramGrant"("expiresAt");

-- CreateIndex
CREATE INDEX "BisuInstagramInbox_processedAt_receivedAt_idx" ON "BisuInstagramInbox"("processedAt", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BisuInstagramInbox_accountId_messageKey_key" ON "BisuInstagramInbox"("accountId", "messageKey");

-- CreateIndex
CREATE UNIQUE INDEX "BisuOpportunity_orderId_key" ON "BisuOpportunity"("orderId");

-- CreateIndex
CREATE INDEX "BisuOpportunity_companyId_personId_idx" ON "BisuOpportunity"("companyId", "personId");

-- AddForeignKey
ALTER TABLE "BisuPerson" ADD CONSTRAINT "BisuPerson_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BisuPerson" ADD CONSTRAINT "BisuPerson_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BisuPersonInterest" ADD CONSTRAINT "BisuPersonInterest_companyId_personId_fkey" FOREIGN KEY ("companyId", "personId") REFERENCES "BisuPerson"("companyId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BisuChannelIdentity" ADD CONSTRAINT "BisuChannelIdentity_companyId_personId_fkey" FOREIGN KEY ("companyId", "personId") REFERENCES "BisuPerson"("companyId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BisuRelationshipEvent" ADD CONSTRAINT "BisuRelationshipEvent_companyId_personId_fkey" FOREIGN KEY ("companyId", "personId") REFERENCES "BisuPerson"("companyId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BisuInstagramAccount" ADD CONSTRAINT "BisuInstagramAccount_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BisuInstagramGrant" ADD CONSTRAINT "BisuInstagramGrant_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BisuInstagramInbox" ADD CONSTRAINT "BisuInstagramInbox_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "BisuInstagramAccount"("accountId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BisuOpportunity" ADD CONSTRAINT "BisuOpportunity_companyId_personId_fkey" FOREIGN KEY ("companyId", "personId") REFERENCES "BisuPerson"("companyId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BisuOpportunity" ADD CONSTRAINT "BisuOpportunity_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SalesOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
