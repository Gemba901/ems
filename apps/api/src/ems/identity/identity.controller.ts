import {
  Body, Controller, Get, Header, Param, Patch, Query, Req, UnauthorizedException, UseGuards,
} from '@nestjs/common';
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
import { EmployeeDirectoryPageDto } from '../dto/ems.dto';
import { EmsIdentityService } from './identity.service';
import { LicenceEligibilityDto } from './licence-eligibility';
import { UpdateIdentityDto } from './update-identity.dto';

export function identityViewer(request: TenantRequest) {
  const organizationId = request.tenant?.organizationId;
  const user = request.user;
  if (!organizationId || !user?.userId || user.organizationId !== organizationId) {
    throw new UnauthorizedException('Company context is required');
  }
  return { organizationId, userId: user.userId, role: user.roleLevel };
}


@Controller('ems/identity')
@TenantRequired()
@UseGuards(TrustedTenantContextGuard, JwtAuthGuard, TenantGuard, RolesGuard, ModuleGuard)
@RequiresModule(ModuleType.EMS)
export class EmsIdentityController {
  constructor(private readonly identity: EmsIdentityService) {}

  @Get('me')
  @Header('Cache-Control', 'private, no-store')
  mine(@Req() request: TenantRequest, @Query('reveal') reveal?: string) {
    return this.identity.read(identityViewer(request), undefined, reveal === 'true');
  }

  @Get('employees')
  @Roles(Role.HR)
  @Header('Cache-Control', 'private, no-store')
  employees(@Req() request: TenantRequest, @Query() query: EmployeeDirectoryPageDto) {
    return this.identity.listEmployees(identityViewer(request), query);
  }

  @Get('employees/:id')
  @Roles(Role.HR)
  @Header('Cache-Control', 'private, no-store')
  employee(@Req() request: TenantRequest, @Param('id') id: string, @Query('reveal') reveal?: string) {
    return this.identity.read(identityViewer(request), id, reveal === 'true');
  }

  @Get('eligibility')
  @Header('Cache-Control', 'private, no-store')
  eligibility(@Req() request: TenantRequest, @Query() query: LicenceEligibilityDto) {
    return this.identity.eligibility(identityViewer(request), query);
  }

  @Patch('employees/:id')
  @Roles(Role.HR)
  @Header('Cache-Control', 'private, no-store')
  update(@Req() request: TenantRequest, @Param('id') id: string, @Body() dto: UpdateIdentityDto) {
    return this.identity.update(identityViewer(request), id, dto);
  }
}
