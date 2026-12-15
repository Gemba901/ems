-- EMS Module 4: employment contract, dated reporting trail, job descriptions by position (versions, issues, acknowledgements).
-- CreateTable
CREATE TABLE "EmsEmploymentContract" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "updatedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmsEmploymentContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmsReportingChange" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "fromReporting" TEXT,
    "fromReportingLabel" TEXT,
    "toReporting" TEXT,
    "toReportingLabel" TEXT,
    "fromDepartmentId" TEXT,
    "fromDepartmentName" TEXT,
    "toDepartmentId" TEXT,
    "toDepartmentName" TEXT,
    "effectiveDate" DATE NOT NULL,
    "reason" TEXT,
    "changedByUserId" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmsReportingChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmsJobDescription" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "positionKey" TEXT NOT NULL,
    "jobTitle" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmsJobDescription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmsJobDescriptionVersion" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "jobDescriptionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "fileUrl" TEXT,
    "fileName" TEXT,
    "body" TEXT,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedByUserId" TEXT NOT NULL,

    CONSTRAINT "EmsJobDescriptionVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmsJobDescriptionIssue" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedByUserId" TEXT NOT NULL,
    "acknowledgedAt" TIMESTAMP(3),

    CONSTRAINT "EmsJobDescriptionIssue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmsEmploymentContract_employeeId_key" ON "EmsEmploymentContract"("employeeId");

-- CreateIndex
CREATE INDEX "EmsEmploymentContract_organizationId_endDate_idx" ON "EmsEmploymentContract"("organizationId", "endDate");

-- CreateIndex
CREATE INDEX "EmsReportingChange_organizationId_employeeId_effectiveDate_idx" ON "EmsReportingChange"("organizationId", "employeeId", "effectiveDate");

-- CreateIndex
CREATE UNIQUE INDEX "EmsJobDescription_organizationId_departmentId_positionKey_key" ON "EmsJobDescription"("organizationId", "departmentId", "positionKey");

-- CreateIndex
CREATE UNIQUE INDEX "EmsJobDescriptionVersion_jobDescriptionId_version_key" ON "EmsJobDescriptionVersion"("jobDescriptionId", "version");

-- CreateIndex
CREATE INDEX "EmsJobDescriptionIssue_organizationId_employeeId_idx" ON "EmsJobDescriptionIssue"("organizationId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "EmsJobDescriptionIssue_versionId_employeeId_key" ON "EmsJobDescriptionIssue"("versionId", "employeeId");

-- AddForeignKey
ALTER TABLE "EmsEmploymentContract" ADD CONSTRAINT "EmsEmploymentContract_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmsReportingChange" ADD CONSTRAINT "EmsReportingChange_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmsJobDescription" ADD CONSTRAINT "EmsJobDescription_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmsJobDescriptionVersion" ADD CONSTRAINT "EmsJobDescriptionVersion_jobDescriptionId_fkey" FOREIGN KEY ("jobDescriptionId") REFERENCES "EmsJobDescription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmsJobDescriptionIssue" ADD CONSTRAINT "EmsJobDescriptionIssue_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "EmsJobDescriptionVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmsJobDescriptionIssue" ADD CONSTRAINT "EmsJobDescriptionIssue_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

