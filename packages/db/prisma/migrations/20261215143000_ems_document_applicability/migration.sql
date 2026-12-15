-- NULL keeps existing records undecided. Only an explicit false excludes a document.
ALTER TABLE "EmsIdentityStatutory"
    ADD COLUMN "passportRequired" BOOLEAN,
    ADD COLUMN "occupationalLicenceRequired" BOOLEAN;
