import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { ChangeStripesDto, SaveGradeRulesDto } from './dto/grade-rules.dto';
import { GradeRulesService } from './grade-rules.service';

@Controller('dojos/:dojoId')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class GradeRulesController {
  constructor(private readonly rules: GradeRulesService) {}

  @Get('grade-requirements')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  list(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.rules.list(dojoId, req.user.sub);
  }

  @Put('grade-requirements')
  @DojoRoles(DojoRole.PROFESSOR)
  save(
    @Param('dojoId') dojoId: string,
    @Body() dto: SaveGradeRulesDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.rules.save(dojoId, req.user.sub, dto);
  }

  @Get('students/:studentId/grade-status')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  status(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.rules.status(dojoId, studentId, req.user.sub);
  }

  @Post('students/:studentId/stripes')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  changeStripes(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body() dto: ChangeStripesDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.rules.changeStripes(dojoId, studentId, req.user.sub, dto.delta);
  }
}
