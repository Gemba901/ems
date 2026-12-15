ALTER TABLE "EmsIdentityStatutory"
    ADD COLUMN "policeClearanceSubmitted" BOOLEAN,
    ADD COLUMN "policeClearanceCertificateNumber" TEXT,
    ADD COLUMN "policeClearanceIssueDate" DATE,
    ADD COLUMN "policeClearanceNextDueDate" DATE,
    ADD COLUMN "drivingLicenceRequired" BOOLEAN,
    ADD COLUMN "drivingLicenceNumber" TEXT,
    ADD COLUMN "drivingLicenceClass" TEXT,
    ADD COLUMN "drivingLicenceExpiryDate" DATE,
    ADD COLUMN "occupationalLicence" TEXT,
    ADD COLUMN "occupationalLicenceExpiryDate" DATE;
