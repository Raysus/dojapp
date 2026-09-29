import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common'
import { DojoRole, UserRole } from '@prisma/client'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator'
import { Roles } from '../authorization/decorators/roles.decorator'
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard'
import { CreateClassSlotDto, UpdateClassSlotDto } from './dto/schedule.dto'
import { ScheduleService } from './schedule.service'

@Controller('dojos/:dojoId/schedule')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class DojoScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  @Get()
  @DojoRoles(DojoRole.STUDENT, DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  list(@Param('dojoId') dojoId: string, @Req() req) {
    return this.schedule.listForDojo(dojoId, req.user.sub)
  }

  @Post()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  create(@Param('dojoId') dojoId: string, @Body() dto: CreateClassSlotDto, @Req() req) {
    return this.schedule.create(dojoId, req.user.sub, dto)
  }

  @Patch(':slotId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  update(
    @Param('dojoId') dojoId: string,
    @Param('slotId') slotId: string,
    @Body() dto: UpdateClassSlotDto,
    @Req() req,
  ) {
    return this.schedule.update(dojoId, slotId, req.user.sub, dto)
  }

  @Delete(':slotId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  archive(@Param('dojoId') dojoId: string, @Param('slotId') slotId: string, @Req() req) {
    return this.schedule.archive(dojoId, slotId, req.user.sub)
  }
}

@Controller('students/me/schedule')
@UseGuards(JwtAuthGuard)
export class StudentScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  @Get()
  @Roles(UserRole.STUDENT)
  listMine(@Req() req) {
    return this.schedule.listMine(req.user.sub)
  }
}
