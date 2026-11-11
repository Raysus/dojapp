import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { DojoRole } from '@prisma/client';
import { toString as renderQrCode } from 'qrcode';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { FamilyAccessService } from '../authorization/family-access.service';
import {
  EnrollmentStageDto,
  EnrollmentDto,
  EnrollmentSettingsDto,
  EnrollmentTokenDto,
  ReviewEnrollmentDto,
  StudentAccessDto,
} from './enrollment.dto';
import { EnrollmentService } from './enrollment.service';

@Controller('public/enrollments')
export class PublicEnrollmentController {
  constructor(private readonly enrollment: EnrollmentService) {}
  @Public()
  @Get('schools/:slug')
  form(@Param('slug') slug: string) {
    return this.enrollment.form(slug);
  }
  @Public()
  @Post('schools/:slug')
  @Throttle({ default: { limit: 5, ttl: 3600000 } })
  submit(@Param('slug') slug: string, @Body() dto: EnrollmentDto) {
    return this.enrollment.submit(slug, dto);
  }
  @Public()
  @Post('inspect')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  inspect(@Body() dto: EnrollmentTokenDto) {
    return this.enrollment.inspect(dto.token);
  }
  @Public()
  @Post('verify')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  verify(@Body() dto: EnrollmentTokenDto) {
    return this.enrollment.verify(dto.token);
  }
}
@Controller('dojos/:dojoId/enrollments')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
@DojoRoles(DojoRole.PROFESSOR)
export class EnrollmentController {
  constructor(private readonly enrollment: EnrollmentService) {}
  @Get('settings') settings(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.enrollment.settings(dojoId, req.user.sub);
  }
  @Put('settings') set(
    @Param('dojoId') dojoId: string,
    @Body() dto: EnrollmentSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.enrollment.setOpen(dojoId, req.user.sub, dto.open);
  }
  @Get('qr')
  @Header('Content-Type', 'image/svg+xml')
  @Header('Cache-Control', 'no-store')
  async qr(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    const settings = await this.enrollment.settings(dojoId, req.user.sub);
    return renderQrCode(settings.url ?? '', { type: 'svg', margin: 2 });
  }
  @Get() @Header('Cache-Control', 'no-store') list(
    @Param('dojoId') dojoId: string,
    @Query('id') id: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.enrollment.list(dojoId, req.user.sub, id);
  }
  @Patch(':id/stage')
  @DojoRoles(DojoRole.PROFESSOR)
  stage(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Body() dto: EnrollmentStageDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.enrollment.updateStage(dojoId, id, req.user.sub, dto);
  }
  @Patch(':id') review(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Body() dto: ReviewEnrollmentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.enrollment.review(dojoId, id, req.user.sub, dto);
  }
}
@Controller('dojos/:dojoId/students/:studentId/access')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class StudentAccessController {
  constructor(private readonly access: FamilyAccessService) {}
  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  read(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.access.read(dojoId, studentId, req.user.sub);
  }
  @Put()
  @DojoRoles(DojoRole.PROFESSOR)
  update(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body() dto: StudentAccessDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.access.update(dojoId, studentId, req.user.sub, dto);
  }
}
