CREATE TABLE "EmsIdentityStatutory" (
    "employeeId" TEXT NOT NULL,
    "nationalIdExpiryDate" DATE,
    "taxPinNumber" TEXT,
    "socialSecurityNumber" TEXT,
    "healthInsuranceNumber" TEXT,

    CONSTRAINT "EmsIdentityStatutory_pkey" PRIMARY KEY ("employeeId"),
    CONSTRAINT "EmsIdentityStatutory_employeeId_fkey"
        FOREIGN KEY ("employeeId") REFERENCES "Employee"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);
