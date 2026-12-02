-- EMS onboarding: "different people" decisions saved per pair, so both records of a pair are cleared at once.
-- Additive only: a new table; existing per-record confirmations keep working.

-- CreateTable
CREATE TABLE "EmsDuplicatePairDecision" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "firstKey" VARCHAR(100) NOT NULL,
    "secondKey" VARCHAR(100) NOT NULL,
    "token" VARCHAR(64) NOT NULL,
    "confirmedByUserId" TEXT NOT NULL,
    "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmsDuplicatePairDecision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmsDuplicatePairDecision_organizationId_firstKey_secondKey_key" ON "EmsDuplicatePairDecision"("organizationId", "firstKey", "secondKey");

-- CreateIndex
CREATE INDEX "EmsDuplicatePairDecision_organizationId_secondKey_idx" ON "EmsDuplicatePairDecision"("organizationId", "secondKey");
