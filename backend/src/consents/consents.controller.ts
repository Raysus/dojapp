import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { DojoRole, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { Roles } from '../authorization/decorators/roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { ConsentsService } from './consents.service';
import { RecordStudentConsentsDto, SaveMyConsentsDto } from './dto/consent.dto';

@Controller('dojos/:dojoId/consents')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class DojoConsentsController {
  constructor(private readonly consents: ConsentsService) {}

  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  overview(@Param('dojoId') dojoId: string) {
    return this.consents.dojoOverview(dojoId);
  }

  @Get(':studentId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  history(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
  ) {
    return this.consents.studentHistory(dojoId, studentId);
  }

  @Post(':studentId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  record(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body() dto: RecordStudentConsentsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.consents.recordForStudent(dojoId, req.user.sub, studentId, dto);
  }
}

@Controller('students/me/consents')
@UseGuards(JwtAuthGuard)
export class StudentConsentsController {
  constructor(private readonly consents: ConsentsService) {}

  @Get()
  @Roles(UserRole.STUDENT)
  listMine(@Req() req: AuthenticatedRequest) {
    return this.consents.listMine(req.user.sub);
  }

  @Post()
  @Roles(UserRole.STUDENT)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  saveMine(@Req() req: AuthenticatedRequest, @Body() dto: SaveMyConsentsDto) {
    return this.consents.saveMine(req.user.sub, dto);
  }
}
