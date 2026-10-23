import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { UpdateStudentProfileDto } from './dto/profile.dto';
import { ProfilesService } from './profiles.service';

@Controller('dojos/:dojoId/students/:studentId/profile')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
@DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get()
  get(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.profiles.get(dojoId, studentId, req.user.sub);
  }

  @Put()
  update(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body() dto: UpdateStudentProfileDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.profiles.update(dojoId, studentId, req.user.sub, dto);
  }
}
