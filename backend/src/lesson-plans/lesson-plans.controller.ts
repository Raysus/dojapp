import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import {
  CreateLessonPlanDto,
  SetClassPlanDto,
  UpdateLessonPlanDto,
} from './dto/lesson-plans.dto';
import { LessonPlansService } from './lesson-plans.service';

@Controller('dojos/:dojoId')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class LessonPlansController {
  constructor(private readonly plans: LessonPlansService) {}

  @Get('lesson-plans')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  list(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.plans.list(dojoId, req.user.sub);
  }

  @Post('lesson-plans')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  create(
    @Param('dojoId') dojoId: string,
    @Body() dto: CreateLessonPlanDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.plans.create(dojoId, req.user.sub, dto);
  }

  @Patch('lesson-plans/:planId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  update(
    @Param('dojoId') dojoId: string,
    @Param('planId') planId: string,
    @Body() dto: UpdateLessonPlanDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.plans.update(dojoId, planId, req.user.sub, dto);
  }

  @Delete('lesson-plans/:planId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  archive(
    @Param('dojoId') dojoId: string,
    @Param('planId') planId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.plans.archive(dojoId, planId, req.user.sub);
  }

  @Get('class-plan')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  classPlan(
    @Param('dojoId') dojoId: string,
    @Query('date') date: string,
    @Query('slotId') slotId: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.plans.classPlan(dojoId, req.user.sub, date ?? '', slotId ?? '');
  }

  @Put('class-plan')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  setClassPlan(
    @Param('dojoId') dojoId: string,
    @Body() dto: SetClassPlanDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.plans.setClassPlan(dojoId, req.user.sub, dto);
  }
}
