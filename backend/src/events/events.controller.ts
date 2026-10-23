import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { Roles } from '../authorization/decorators/roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import {
  CreateEventDto,
  ListEventsQueryDto,
  UpdateEventDto,
} from './dto/event.dto';
import { EventsService } from './events.service';

@Controller('dojos/:dojoId/events')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class DojoEventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  @DojoRoles(DojoRole.STUDENT, DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  list(
    @Param('dojoId') dojoId: string,
    @Query() query: ListEventsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.events.listForDojo(dojoId, req.user.sub, query.upcoming);
  }

  @Post()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  create(
    @Param('dojoId') dojoId: string,
    @Body() dto: CreateEventDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.events.create(dojoId, req.user.sub, dto);
  }

  @Patch(':eventId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  update(
    @Param('dojoId') dojoId: string,
    @Param('eventId') eventId: string,
    @Body() dto: UpdateEventDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.events.update(dojoId, eventId, req.user.sub, dto);
  }

  @Delete(':eventId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  remove(
    @Param('dojoId') dojoId: string,
    @Param('eventId') eventId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.events.remove(dojoId, eventId, req.user.sub);
  }
}

@Controller('students/me/events')
@UseGuards(JwtAuthGuard)
export class StudentEventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  @Roles(UserRole.STUDENT)
  listMine(@Req() req: AuthenticatedRequest) {
    return this.events.listMine(req.user.sub);
  }
}
