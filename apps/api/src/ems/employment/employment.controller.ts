// Module 4 routes under ems/employment: read a person's Module 4 record, edit contract/reporting/role, JD library, issue and acknowledge JDs. Same guard stack as lifecycle.controller.ts.
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Put,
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
import { EmsEmploymentService } from './employment.service';
import {
  IssueJobDescriptionDto,
  PublishJobDescriptionVersionDto,
  ReportingChangeDto,
  UpdateEmploymentContractDto,
  UpdateEmploymentRoleDto,
} from './dto/employment.dto';

/** Roles only open the door; employment-access.ts decides department scope and field rights. */
@Controller('ems/employment')
@TenantRequired()
@UseGuards(TrustedTenantContextGuard, JwtAuthGuard, TenantGuard, RolesGuard, ModuleGuard)
@RequiresModule(ModuleType.EMS)
export class EmsEmploymentController {
  constructor(private readonly employment: EmsEmploymentService) {}

  private viewer(request: TenantRequest) {
    const organizationId = request.tenant?.organizationId;
    if (!organizationId || !request.user?.userId || request.user.organizationId !== organizationId)
      throw new UnauthorizedException('Company context is required');
    return this.employment.viewer(organizationId, request.user.userId as string, request.user.roleLevel as Role | undefined);
  }

  /** GET /ems/employment/me: your own contract, reporting, role and job description. */
  @Get('me')
  @Header('Cache-Control', 'private, no-store')
  async mine(@Req() request: TenantRequest) {
    return this.employment.mine(await this.viewer(request));
  }

  /** GET /ems/employment/people: the Module 4 list (HR everyone, HOD own department). */
  @Get('people')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR, Role.HOD)
  @Header('Cache-Control', 'private, no-store')
  async people(@Req() request: TenantRequest) {
    return this.employment.people(await this.viewer(request));
  }

  /** GET /ems/employment/employees/:id/reporting-options: managers, reporting bodies and (HR) departments. */
  @Get('employees/:id/reporting-options')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR, Role.HOD)
  @Header('Cache-Control', 'private, no-store')
  async reportingOptions(@Param('id') id: string, @Req() request: TenantRequest) {
    return this.employment.reportingOptions(await this.viewer(request), id);
  }

  /** GET /ems/employment/employees/:id: HR any person; a HOD their department; anyone themselves. */
  @Get('employees/:id')
  @Header('Cache-Control', 'private, no-store')
  async record(@Param('id') id: string, @Req() request: TenantRequest) {
    return this.employment.record(await this.viewer(request), id);
  }

  /** PUT /ems/employment/employees/:id/contract: HR only. */
  @Put('employees/:id/contract')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR)
  async contract(@Param('id') id: string, @Body() dto: UpdateEmploymentContractDto, @Req() request: TenantRequest) {
    return this.employment.updateContract(await this.viewer(request), id, dto);
  }

  /** POST /ems/employment/employees/:id/reporting-changes: manager (HR, HOD) and/or department (HR), with effective date. */
  @Post('employees/:id/reporting-changes')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR, Role.HOD)
  async reporting(@Param('id') id: string, @Body() dto: ReportingChangeDto, @Req() request: TenantRequest) {
    return this.employment.changeReporting(await this.viewer(request), id, dto);
  }

  /** PATCH /ems/employment/employees/:id/role: job title (HR), level and grade (HR, HOD). */
  @Patch('employees/:id/role')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR, Role.HOD)
  async role(@Param('id') id: string, @Body() dto: UpdateEmploymentRoleDto, @Req() request: TenantRequest) {
    return this.employment.updateRole(await this.viewer(request), id, dto);
  }

  /** GET /ems/employment/job-descriptions: the JD library by position (HR all, HOD own department). */
  @Get('job-descriptions')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR, Role.HOD)
  @Header('Cache-Control', 'private, no-store')
  async jobDescriptions(@Req() request: TenantRequest) {
    return this.employment.jobDescriptions(await this.viewer(request));
  }

  /** POST /ems/employment/job-descriptions/versions: publish the next version (file or text) for a position. */
  @Post('job-descriptions/versions')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR, Role.HOD)
  async publish(@Body() dto: PublishJobDescriptionVersionDto, @Req() request: TenantRequest) {
    return this.employment.publishJobDescriptionVersion(await this.viewer(request), dto);
  }

  /** POST /ems/employment/job-descriptions/versions/:versionId/issue: to named holders, or all who don't have it. */
  @Post('job-descriptions/versions/:versionId/issue')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.HR, Role.HOD)
  async issue(@Param('versionId') versionId: string, @Body() dto: IssueJobDescriptionDto, @Req() request: TenantRequest) {
    return this.employment.issueJobDescription(await this.viewer(request), versionId, dto);
  }

  /** POST /ems/employment/job-description-issues/:issueId/acknowledge: "I've read and accept this". */
  @Post('job-description-issues/:issueId/acknowledge')
  async acknowledge(@Param('issueId') issueId: string, @Req() request: TenantRequest) {
    return this.employment.acknowledge(await this.viewer(request), issueId);
  }
}
