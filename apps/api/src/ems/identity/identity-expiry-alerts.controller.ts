import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import { ModuleType } from 'db';
import { RequiresModule } from '../../auth/decorators/module.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ModuleGuard } from '../../auth/guards/module.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Role } from '../../common/enum/role.enum';
import type { TenantRequest } from '../../tenancy/tenant-context';
import { TenantGuard } from '../../tenancy/tenant.guard';
import { TenantRequired } from '../../tenancy/tenant-route.decorator';
import { TrustedTenantContextGuard } from '../../tenancy/trusted-tenant-context.guard';
import { identityViewer } from './identity.controller';
import { IdentityExpiryAlertsDto } from './identity-expiry-alerts';
import { EmsIdentityExpiryAlertsService } from './identity-expiry-alerts.service';

@Controller('ems/identity/expiry-alerts')
@TenantRequired()
@UseGuards(
  TrustedTenantContextGuard,
  JwtAuthGuard,
  TenantGuard,
  RolesGuard,
  ModuleGuard,
)
@RequiresModule(ModuleType.EMS)
export class EmsIdentityExpiryAlertsController {
  constructor(private readonly alerts: EmsIdentityExpiryAlertsService) {}

  @Get('me')
  @Header('Cache-Control', 'private, no-store')
  mine(@Req() request: TenantRequest, @Query() query: IdentityExpiryAlertsDto) {
    return this.alerts.list(identityViewer(request), query, true);
  }

  @Get()
  @Roles(Role.HR)
  @Header('Cache-Control', 'private, no-store')
  register(
    @Req() request: TenantRequest,
    @Query() query: IdentityExpiryAlertsDto,
  ) {
    return this.alerts.list(identityViewer(request), query, false);
  }
}
