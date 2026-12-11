import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Query,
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
import { EmsRecordModulesService } from './record-modules.service';
import { UpdateRecordSectionDto } from '../dto/record-module.dto';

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
  constructor(
    private readonly lifecycle: EmsLifecycleService,
    private readonly modules: EmsRecordModulesService,
  ) {}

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
    return this.lifecycle.forEmployee(id, this.viewer(request).organizationId);
  }

  /** GET /ems/lifecycle/me/modules/:slug: one module of your own record (read-only for now). */
  @Get('me/modules/:slug')
  @Header('Cache-Control', 'private, no-store')
  myModule(@Param('slug') slug: string, @Req() request: TenantRequest) {
    return this.modules.mine(slug, this.viewer(request));
  }

  /** GET /ems/lifecycle/modules/:slug/people: everyone's score for one module, lowest first. */
  @Get('modules/:slug/people')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR)
  @Header('Cache-Control', 'private, no-store')
  modulePeople(@Param('slug') slug: string, @Req() request: TenantRequest) {
    return this.modules.people(slug, this.viewer(request));
  }

  /** GET /ems/lifecycle/modules/:slug/contacts: a HOD's department, the contacts they may see (Module 3). */
  @Get('modules/:slug/contacts')
  @Roles(Role.HOD)
  @Header('Cache-Control', 'private, no-store')
  moduleContacts(@Param('slug') slug: string, @Req() request: TenantRequest) {
    return this.modules.contacts(slug, this.viewer(request));
  }

  /** GET /ems/lifecycle/employees/:id/modules/:slug: one module of a person's record (HR; a HOD for some sections). */
  @Get('employees/:id/modules/:slug')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR, Role.HOD)
  @Header('Cache-Control', 'private, no-store')
  employeeModule(@Param('id') id: string, @Param('slug') slug: string, @Req() request: TenantRequest) {
    return this.modules.forEmployee(slug, id, this.viewer(request));
  }

  /** PATCH /ems/lifecycle/employees/:id/modules/:slug/sections/:code: HR saves one section; every change is logged. */
  @Patch('employees/:id/modules/:slug/sections/:code')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR)
  updateSection(
    @Param('id') id: string,
    @Param('slug') slug: string,
    @Param('code') code: string,
    @Body() body: UpdateRecordSectionDto,
    @Req() request: TenantRequest,
  ) {
    return this.modules.updateSection(slug, id, code, body, this.viewer(request));
  }

  /** GET /ems/lifecycle/employees/:id/changes?module=: the record's change history, newest first. */
  @Get('employees/:id/changes')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR)
  @Header('Cache-Control', 'private, no-store')
  changes(@Param('id') id: string, @Query('module') module: string | undefined, @Req() request: TenantRequest) {
    return this.modules.changes(id, this.viewer(request), module || undefined);
  }
}
