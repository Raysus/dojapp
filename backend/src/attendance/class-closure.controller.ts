import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { ClassClosureService } from './class-closure.service';
import { SaveClassClosureDto } from './dto/class-closure.dto';

@Controller('dojos/:dojoId/class-closure')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class ClassClosureController {
  constructor(private readonly closures: ClassClosureService) {}
  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  get(
    @Param('dojoId') dojoId: string,
    @Query('date') date: string,
    @Query('slotId') slotId: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.closures.get(dojoId, req.user.sub, date ?? '', slotId ?? '');
  }
  @Put()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  save(
    @Param('dojoId') dojoId: string,
    @Body() dto: SaveClassClosureDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.closures.save(dojoId, req.user.sub, dto);
  }
}
