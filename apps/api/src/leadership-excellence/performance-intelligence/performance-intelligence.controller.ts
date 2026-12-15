import {
  Controller,
  Get,
  Header,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ModuleType } from 'db';
import { TenantRequired } from '../../tenancy/tenant-route.decorator';
import { TrustedTenantContextGuard } from '../../tenancy/trusted-tenant-context.guard';
import { TenantGuard } from '../../tenancy/tenant.guard';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { ModuleGuard } from '../../auth/guards/module.guard';
import { RequiresModule } from '../../auth/decorators/module.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { AccessTokenPayload } from '../../auth/access-token-payload';
import { LEX_ALL } from '../common/lex-roles';
import { PerformanceIntelligenceService } from './performance-intelligence.service';
import { IntelligenceQueryDto } from './dto/intelligence-query.dto';

@TenantRequired()
@Controller('leadership-excellence/performance-intelligence')
@UseGuards(
  TrustedTenantContextGuard,
  JwtAuthGuard,
  TenantGuard,
  RolesGuard,
  ModuleGuard,
)
@RequiresModule(ModuleType.LEADERSHIP_EXCELLENCE)
@Roles(...LEX_ALL)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class PerformanceIntelligenceController {
  constructor(private readonly service: PerformanceIntelligenceService) {}

  @Get('dashboard')
  @Header('Cache-Control', 'no-store')
  dashboard(
    @CurrentUser() user: AccessTokenPayload,
    @Query() filters: IntelligenceQueryDto,
  ) {
    return this.service.getReport(user, filters);
  }

  @Get('reports')
  @Header('Cache-Control', 'no-store')
  reports(
    @CurrentUser() user: AccessTokenPayload,
    @Query() filters: IntelligenceQueryDto,
  ) {
    return this.service.getReport(user, filters);
  }

  @Get('reports/export.csv')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="performance-intelligence.csv"',
  )
  exportCsv(
    @CurrentUser() user: AccessTokenPayload,
    @Query() filters: IntelligenceQueryDto,
  ) {
    return this.service.exportCsv(user, filters);
  }
}
