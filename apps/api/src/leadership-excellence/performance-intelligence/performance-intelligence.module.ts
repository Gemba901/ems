import { Module } from '@nestjs/common';
import { TenancyModule } from '../../tenancy/tenancy.module';
import { AuthModule } from '../../auth/auth.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { ModuleGuard } from '../../auth/guards/module.guard';
import { ExecutionModule } from '../execution/execution.module';
import { PerformancePlanningModule } from '../performance-planning/performance-planning.module';
import { MonitoringControlModule } from '../monitoring-control/monitoring-control.module';
import { ReviewsDevelopmentModule } from '../reviews-development/reviews-development.module';
import { PerformanceIntelligenceLibraryModule } from './library/performance-intelligence-library.module';
import { PerformanceIntelligenceController } from './performance-intelligence.controller';
import { PerformanceIntelligenceService } from './performance-intelligence.service';

@Module({
  imports: [
    TenancyModule,
    AuthModule,
    PrismaModule,
    PerformanceIntelligenceLibraryModule,
    PerformancePlanningModule,
    ExecutionModule,
    MonitoringControlModule,
    ReviewsDevelopmentModule,
  ],
  controllers: [PerformanceIntelligenceController],
  providers: [PerformanceIntelligenceService, ModuleGuard],
  exports: [PerformanceIntelligenceService],
})
export class PerformanceIntelligenceModule {}
