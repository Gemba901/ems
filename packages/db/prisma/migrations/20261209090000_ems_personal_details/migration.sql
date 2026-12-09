-- Additive: Module 2's new personal, contact and address details (one row per employee), and the record change log.
-- No existing table or data changes.
CREATE TABLE "EmsPersonalDetails" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "preferredName" VARCHAR(80),
    "countryOfBirth" VARCHAR(80),
    "personalEmail" VARCHAR(320),
    "workMobile" VARCHAR(32),
    "currentAddress" VARCHAR(500),
    "countryOfResidence" VARCHAR(80),
    "residenceStatus" VARCHAR(40),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmsPersonalDetails_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EmsRecordChange" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "module" VARCHAR(60) NOT NULL,
    "field" VARCHAR(60) NOT NULL,
    "oldValue" VARCHAR(1000),
    "newValue" VARCHAR(1000),
    "source" VARCHAR(20) NOT NULL,
    "changedByUserId" TEXT,
    "changedByName" VARCHAR(200),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmsRecordChange_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EmsPersonalDetails_employeeId_key" ON "EmsPersonalDetails"("employeeId");
CREATE INDEX "EmsPersonalDetails_organizationId_idx" ON "EmsPersonalDetails"("organizationId");
CREATE INDEX "EmsRecordChange_organizationId_employeeId_createdAt_idx" ON "EmsRecordChange"("organizationId", "employeeId", "createdAt");
CREATE INDEX "EmsRecordChange_employeeId_module_idx" ON "EmsRecordChange"("employeeId", "module");

ALTER TABLE "EmsPersonalDetails" ADD CONSTRAINT "EmsPersonalDetails_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmsRecordChange" ADD CONSTRAINT "EmsRecordChange_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
