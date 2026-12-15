ALTER TABLE "EmsIdentityStatutory"
    ADD COLUMN "passportNumber" TEXT,
    ADD COLUMN "passportIssuingCountry" TEXT,
    ADD COLUMN "passportExpiryDate" DATE,
    ADD COLUMN "workPermitRequired" BOOLEAN,
    ADD COLUMN "workPermitNumber" TEXT,
    ADD COLUMN "workPermitExpiryDate" DATE;
