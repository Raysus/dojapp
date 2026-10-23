import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { ClassRequestsService } from './class-requests.service';
import {
  CreateAbsenceNoticeDto,
  ReviewAbsenceNoticeDto,
} from './dto/class-request.dto';

@Controller('dojos/:dojoId/class-requests')
@UseGuards(JwtAuthGuard)
export class ClassRequestsController {
  constructor(private readonly requests: ClassRequestsService) {}

  @Get('availability')
  availability(
    @Param('dojoId') dojoId: string,
    @Query('date') date: string,
    @Query('studentId') studentId: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.requests.availability(dojoId, req.user.sub, date, studentId);
  }

  @Get('mine')
  mine(
    @Param('dojoId') dojoId: string,
    @Query('studentId') studentId: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.requests.mine(dojoId, req.user.sub, studentId);
  }

  @Post('mine')
  create(
    @Param('dojoId') dojoId: string,
    @Body() dto: CreateAbsenceNoticeDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.requests.create(dojoId, req.user.sub, dto);
  }

  @Post(':id/cancel')
  cancel(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.requests.cancel(dojoId, id, req.user.sub);
  }

  @Get()
  @UseGuards(DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  list(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.requests.list(dojoId, req.user.sub);
  }

  @Patch(':id/review')
  @UseGuards(DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  review(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Body() dto: ReviewAbsenceNoticeDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.requests.review(dojoId, id, req.user.sub, dto);
  }
}
