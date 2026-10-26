import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import {
  CreateClassVacationDto,
  UpdateClassVacationDto,
  WithdrawClassVacationDto,
} from './class-vacations.dto';
import { ClassVacationsService } from './class-vacations.service';

@Controller('dojos/:dojoId/operations/calendar/vacations')
@UseGuards(JwtAuthGuard)
export class ClassVacationsController {
  constructor(private readonly vacations: ClassVacationsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.vacations.list(dojoId, req.user.sub);
  }

  @Post()
  @UseGuards(DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  create(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateClassVacationDto,
  ) {
    return this.vacations.create(dojoId, req.user.sub, dto);
  }

  @Patch(':id')
  @UseGuards(DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  update(
    @Param('dojoId') dojoId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateClassVacationDto,
  ) {
    return this.vacations.update(dojoId, req.user.sub, id, dto);
  }

  @Post(':id/withdraw')
  @UseGuards(DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  withdraw(
    @Param('dojoId') dojoId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: WithdrawClassVacationDto,
  ) {
    return this.vacations.withdraw(dojoId, req.user.sub, id, dto);
  }
}
