import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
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
import {
  ListIdentityCorrectionsDto,
  ReviewIdentityCorrectionDto,
  SubmitIdentityCorrectionDto,
} from './identity-correction.dto';
import { identityViewer } from './identity.controller';
import { EmsIdentityCorrectionsService } from './identity-corrections.service';

@Controller('ems/identity/corrections')
@TenantRequired()
@UseGuards(
  TrustedTenantContextGuard,
  JwtAuthGuard,
  TenantGuard,
  RolesGuard,
  ModuleGuard,
)
@RequiresModule(ModuleType.EMS)
export class EmsIdentityCorrectionsController {
  constructor(private readonly corrections: EmsIdentityCorrectionsService) {}

  @Post()
  @Header('Cache-Control', 'private, no-store')
  submit(
    @Req() request: TenantRequest,
    @Body() body: SubmitIdentityCorrectionDto,
  ) {
    return this.corrections.submit(identityViewer(request), body);
  }

  @Get('me')
  @Header('Cache-Control', 'private, no-store')
  mine(
    @Req() request: TenantRequest,
    @Query() query: ListIdentityCorrectionsDto,
  ) {
    return this.corrections.list(identityViewer(request), query, true);
  }

  @Get()
  @Roles(Role.HR)
  @Header('Cache-Control', 'private, no-store')
  queue(
    @Req() request: TenantRequest,
    @Query() query: ListIdentityCorrectionsDto,
  ) {
    return this.corrections.list(identityViewer(request), query, false);
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  detail(
    @Req() request: TenantRequest,
    @Param('id') id: string,
    @Query('reveal') reveal?: string,
  ) {
    return this.corrections.detail(
      identityViewer(request),
      id,
      reveal === 'true',
    );
  }

  @Patch(':id/acknowledge')
  @Roles(Role.HR)
  @Header('Cache-Control', 'private, no-store')
  acknowledge(@Req() request: TenantRequest, @Param('id') id: string) {
    return this.corrections.acknowledge(identityViewer(request), id);
  }

  @Patch(':id/review')
  @Roles(Role.HR)
  @Header('Cache-Control', 'private, no-store')
  review(
    @Req() request: TenantRequest,
    @Param('id') id: string,
    @Body() body: ReviewIdentityCorrectionDto,
  ) {
    return this.corrections.review(identityViewer(request), id, body);
  }
}
