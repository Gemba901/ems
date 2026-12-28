-- AlterEnum
ALTER TYPE "LexStrategicDirectionAction" ADD VALUE 'SIGNED_OFF';

-- CreateTable
CREATE TABLE "LexStrategicDirectionSignOff" (
    "id" TEXT NOT NULL,
    "directionId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL,
    "version" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LexStrategicDirectionSignOff_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LexStrategicDirectionSignOff_directionId_version_idx" ON "LexStrategicDirectionSignOff"("directionId", "version");

-- CreateIndex
CREATE INDEX "LexStrategicDirectionSignOff_organizationId_idx" ON "LexStrategicDirectionSignOff"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "LexStrategicDirectionSignOff_directionId_employeeId_submitt_key" ON "LexStrategicDirectionSignOff"("directionId", "employeeId", "submittedAt");

-- AddForeignKey
ALTER TABLE "LexStrategicDirectionSignOff" ADD CONSTRAINT "LexStrategicDirectionSignOff_directionId_fkey" FOREIGN KEY ("directionId") REFERENCES "LexStrategicDirection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LexStrategicDirectionSignOff" ADD CONSTRAINT "LexStrategicDirectionSignOff_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

