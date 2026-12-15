import { Module } from '@nestjs/common';
import { TenancyModule } from '../../tenancy/tenancy.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../../auth/auth.module';
import { ModuleGuard } from '../../auth/guards/module.guard';
import { PerformancePlanningController } from './performance-planning.controller';
import { PerformancePlanningService } from './performance-planning.service';
import { PlanningReferencesService } from './planning-references.service';
import { PlanningArea02CalendarService } from './planning-area02-calendar.service';
import { PlanningPeopleService } from './planning-people.service';
import { CoreRecordsPlanningPeopleMetadataSource } from './planning-people-metadata.source';
import {
  PLANNING_PEOPLE_SOURCE,
  PLANNING_PEOPLE_METADATA_SOURCE,
} from './planning-people.contracts';
import { PlanningEvidenceService } from './planning-evidence.service';
import { PlanningBackupService } from './planning-backup.service';
import { PlanningLibraryService } from './planning-library.service';
import { StrategicDirectionModule } from '../strategic-direction/strategic-direction.module';
import { OrganisationFrameworkModule } from '../organisation-framework/organisation-framework.module';
import { PerformanceIntelligenceLibraryModule } from '../performance-intelligence/library/performance-intelligence-library.module';
import { WorkScheduleService } from '../../work/work-schedule';

@Module({
  imports: [
    TenancyModule,
    PrismaModule,
    AuthModule,
    StrategicDirectionModule,
    OrganisationFrameworkModule,
    PerformanceIntelligenceLibraryModule,
  ],
  controllers: [PerformancePlanningController],
  providers: [
    PerformancePlanningService,
    PlanningReferencesService,
    PlanningArea02CalendarService,
    { provide: PLANNING_PEOPLE_SOURCE, useClass: PlanningPeopleService },
    {
      provide: PLANNING_PEOPLE_METADATA_SOURCE,
      useClass: CoreRecordsPlanningPeopleMetadataSource,
    },
    PlanningEvidenceService,
    PlanningBackupService,
    PlanningLibraryService,
    WorkScheduleService,
    ModuleGuard,
  ],
  exports: [PerformancePlanningService],
})
export class PerformancePlanningModule {}
