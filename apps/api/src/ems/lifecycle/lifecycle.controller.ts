import {
  Controller,
  Get,
  Header,
  Param,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ModuleType } from 'db';
import { TrustedTenantContextGuard } from 'src/tenancy/trusted-tenant-context.guard';
import { TenantGuard } from 'src/tenancy/tenant.guard';
import { TenantRequired } from 'src/tenancy/tenant-route.decorator';
import type { TenantRequest } from 'src/tenancy/tenant-context';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { ModuleGuard } from 'src/auth/guards/module.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { RequiresModule } from 'src/auth/decorators/module.decorator';
import { Role } from 'src/common/enum/role.enum';
import { EmsLifecycleService } from './lifecycle.service';

/** The employee life cycle: record completion by module, where a record came from, and a person's team. */
@Controller('ems/lifecycle')
@TenantRequired()
@UseGuards(
  TrustedTenantContextGuard,
  JwtAuthGuard,
  TenantGuard,
  RolesGuard,
  ModuleGuard,
)
@RequiresModule(ModuleType.EMS)
export class EmsLifecycleController {
  constructor(private readonly lifecycle: EmsLifecycleService) {}

  private viewer(request: TenantRequest) {
    const organizationId = request.tenant?.organizationId;
    if (
      !organizationId ||
      !request.user?.userId ||
      request.user.organizationId !== organizationId
    )
      throw new UnauthorizedException('Company context is required');
    return {
      organizationId,
      userId: request.user.userId as string,
      role: request.user.roleLevel as Role | undefined,
    };
  }

  /** GET /ems/lifecycle/me: your own record's completion, its origin (date only) and your team. */
  @Get('me')
  @Header('Cache-Control', 'private, no-store')
  mine(@Req() request: TenantRequest) {
    const { organizationId, userId } = this.viewer(request);
    return this.lifecycle.mine(userId, organizationId);
  }

  /** GET /ems/lifecycle/overview: completeness for the company (HR, Admin) or a HOD's department. */
  @Get('overview')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR, Role.HOD)
  @Header('Cache-Control', 'private, no-store')
  overview(@Req() request: TenantRequest) {
    const { organizationId, userId, role } = this.viewer(request);
    return this.lifecycle.overview(organizationId, userId, role);
  }

  /** GET /ems/lifecycle/employees/:id: one person's life cycle, with who imported and registered them. */
  @Get('employees/:id')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR)
  @Header('Cache-Control', 'private, no-store')
  employee(@Param('id') id: string, @Req() request: TenantRequest) {
    const { organizationId, userId, role } = this.viewer(request);
    return this.lifecycle.forEmployee(id, organizationId, userId, role);
  }
}
