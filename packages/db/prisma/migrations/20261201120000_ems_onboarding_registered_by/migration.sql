-- Who registered each imported employee (the user who started that registration).
ALTER TABLE "EmsOnboardingRecord" ADD COLUMN "registeredById" TEXT;
