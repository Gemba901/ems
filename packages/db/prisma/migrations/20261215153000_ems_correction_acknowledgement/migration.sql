-- A previously completed review has no known receipt time. Leave it unrecorded.
ALTER TABLE "EmsIdentityCorrection"
    ADD COLUMN "acknowledgedAt" TIMESTAMP(3),
    ADD COLUMN "acknowledgedBy" TEXT,
    ADD COLUMN "acknowledgerName" TEXT,
    ADD COLUMN "acknowledgementSeconds" INTEGER,
    ADD CONSTRAINT "EmsIdentityCorrection_acknowledgement_check" CHECK (
        ("acknowledgedAt" IS NULL AND "acknowledgedBy" IS NULL
         AND "acknowledgerName" IS NULL AND "acknowledgementSeconds" IS NULL)
        OR
        ("acknowledgedAt" IS NOT NULL AND "acknowledgedBy" IS NOT NULL
         AND "acknowledgerName" IS NOT NULL AND "acknowledgementSeconds" IS NOT NULL
         AND "acknowledgedBy" <> "submittedBy"
         AND "acknowledgedAt" >= "createdAt"
         AND "acknowledgementSeconds" = FLOOR(EXTRACT(EPOCH FROM ("acknowledgedAt" - "createdAt"))))
    );
