-- Additive: Module 3's family, next-of-kin and guarantor details (one row per employee).
-- No existing table or data changes; the emergency contact stays on "Employee".
CREATE TABLE "EmsFamilyDetails" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "maritalStatus" VARCHAR(20),
    "spouseName" VARCHAR(200),
    "dependants" INTEGER,
    "nextOfKinName" VARCHAR(200),
    "nextOfKinRelationship" VARCHAR(80),
    "nextOfKinPhone" VARCHAR(32),
    "guarantorRequired" BOOLEAN,
    "guarantorName" VARCHAR(200),
    "guarantorRelationship" VARCHAR(80),
    "guarantorPhone" VARCHAR(32),
    "guarantorAddress" VARCHAR(500),
    "guarantorHrContacted" BOOLEAN,
    "guarantorContactDate" DATE,
    "guarantorVerification" VARCHAR(20),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmsFamilyDetails_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EmsFamilyDetails_employeeId_key" ON "EmsFamilyDetails"("employeeId");
CREATE INDEX "EmsFamilyDetails_organizationId_idx" ON "EmsFamilyDetails"("organizationId");

ALTER TABLE "EmsFamilyDetails" ADD CONSTRAINT "EmsFamilyDetails_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
