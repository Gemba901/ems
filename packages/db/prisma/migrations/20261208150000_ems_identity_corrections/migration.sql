CREATE TYPE "EmsIdentityCorrectionStatus" AS ENUM ('PENDING', 'APPROVED', 'RETURNED');

CREATE TABLE "EmsIdentityCorrection" (
    "id" TEXT PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "submittedBy" TEXT NOT NULL,
    "proofAssetId" TEXT NOT NULL REFERENCES "FileAsset"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    "fields" TEXT[] NOT NULL,
    "before" JSONB NOT NULL,
    "changes" JSONB NOT NULL,
    "status" "EmsIdentityCorrectionStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "reviewerName" TEXT,
    "reason" TEXT
);
CREATE INDEX "EmsIdentityCorrection_organizationId_status_createdAt_idx"
    ON "EmsIdentityCorrection" ("organizationId", "status", "createdAt");
CREATE INDEX "EmsIdentityCorrection_employeeId_createdAt_idx"
    ON "EmsIdentityCorrection" ("employeeId", "createdAt");
