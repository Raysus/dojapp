import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { Roles } from '../authorization/decorators/roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { BudoService } from './budo.service';
import { AddBudoRecordDto, TransferStudentDto } from './dto/budo.dto';

@Controller('dojos/:dojoId')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class BudoController {
  constructor(private readonly budo: BudoService) {}

  @Get('budo-records')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  list(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.budo.listForDojo(dojoId, req.user.sub);
  }

  @Post('budo-records')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  add(
    @Param('dojoId') dojoId: string,
    @Body() dto: AddBudoRecordDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.budo.add(dojoId, req.user.sub, dto);
  }

  @Delete('budo-records/:recordId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  remove(
    @Param('dojoId') dojoId: string,
    @Param('recordId') recordId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.budo.remove(dojoId, recordId, req.user.sub);
  }

  @Get('students/:studentId/budo')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  studentBook(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.budo.studentBook(dojoId, studentId, req.user.sub);
  }

  @Get('transfer-targets')
  @DojoRoles(DojoRole.PROFESSOR)
  transferTargets(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.budo.transferTargets(dojoId, req.user.sub);
  }

  @Post('students/:studentId/transfer')
  @DojoRoles(DojoRole.PROFESSOR)
  transfer(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body() dto: TransferStudentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.budo.transfer(dojoId, studentId, req.user.sub, dto);
  }
}

@Controller('students/me/budo')
@UseGuards(JwtAuthGuard)
export class MyBudoController {
  constructor(private readonly budo: BudoService) {}

  @Get()
  @Roles(UserRole.STUDENT)
  mine(@Req() req: AuthenticatedRequest) {
    return this.budo.myBook(req.user.sub);
  }
}
