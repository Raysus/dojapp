import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AttendanceService } from './attendance.service';
import { MarkAttendanceDto } from './dto/mark-attendance.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRole } from '@prisma/client';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';

@Controller('dojos/:dojoId/attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @UseGuards(JwtAuthGuard, DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Get()
  getForDate(
    @Param('dojoId') dojoId: string,
    @Query('date') date: string | undefined,
    @Query('slotId') slotId: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.attendanceService.getAttendanceForDate(
      dojoId,
      req.user.sub,
      date,
      slotId ?? '',
    );
  }

  @UseGuards(JwtAuthGuard, DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Post()
  async markAttendance(
    @Param('dojoId') dojoId: string,
    @Body() body: MarkAttendanceDto[] | { records?: MarkAttendanceDto[] },
    @Req() req: AuthenticatedRequest,
  ) {
    const takenById = req.user.sub;
    const items = Array.isArray(body) ? body : (body?.records ?? []);

    if (!Array.isArray(items) || items.length === 0) {
      return [];
    }

    return this.attendanceService.markAttendanceBatch({
      dojoId,
      takenById,
      items: items.map((item) => ({
        userId: item.userId,
        expectedVersion: item.expectedVersion,
        present: item.present,
        late: item.late,
        note: item.note,
        date: item.date ? new Date(item.date) : undefined,
        slotId: item.slotId ?? '',
      })),
    });
  }

  @UseGuards(JwtAuthGuard, DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Get('metrics')
  getMetrics(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.attendanceService.getAttendanceMetrics(dojoId, req.user.sub);
  }

  @UseGuards(JwtAuthGuard, DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Get('by-class')
  getByClass(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.attendanceService.getAttendanceByClass(dojoId, req.user.sub);
  }
}
