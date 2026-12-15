ALTER TABLE "Task"
    ADD COLUMN "licenceRequirementKind" TEXT,
    ADD COLUMN "licenceRequirementName" VARCHAR(100),
    ADD CONSTRAINT "Task_licence_requirement_check" CHECK (
        ("licenceRequirementKind" IS NULL AND "licenceRequirementName" IS NULL)
        OR ("licenceRequirementKind" IS NOT NULL AND "licenceRequirementKind" IN ('driving', 'occupational')
            AND "licenceRequirementName" IS NOT NULL AND length(trim("licenceRequirementName")) > 0)
    );
