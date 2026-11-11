import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { Public } from '../auth/decorators/public.decorator';
import {
  EventAttendanceDto,
  EventRegistrationDto,
  EventRegistrationSettingsDto,
} from './event-registrations.dto';
import { EventRegistrationsService } from './event-registrations.service';

@Controller()
export class EventRegistrationsController {
  constructor(private readonly service: EventRegistrationsService) {}

  @Public()
  @Get('public/events/:eventId/registration')
  @Header('Cache-Control', 'no-store')
  publicView(@Param('eventId') eventId: string) {
    return this.service.publicView(eventId);
  }

  @Get('event-registrations/:eventId/mine')
  @Header('Cache-Control', 'private, no-store')
  targets(@Param('eventId') eventId: string, @Req() req: AuthenticatedRequest) {
    return this.service.targets(eventId, req.user.sub);
  }

  @Post('event-registrations/:eventId/mine')
  join(
    @Param('eventId') eventId: string,
    @Body() dto: EventRegistrationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.setRegistration(
      eventId,
      req.user.sub,
      dto.studentId,
      true,
    );
  }

  @Delete('event-registrations/:eventId/mine/:studentId')
  cancel(
    @Param('eventId') eventId: string,
    @Param('studentId') studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.setRegistration(
      eventId,
      req.user.sub,
      studentId,
      false,
    );
  }

  @Get('dojos/:dojoId/events/:eventId/registrations')
  @Header('Cache-Control', 'private, no-store')
  staffView(
    @Param('dojoId') dojoId: string,
    @Param('eventId') eventId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.staffView(dojoId, eventId, req.user.sub);
  }

  @Put('dojos/:dojoId/events/:eventId/registrations')
  configure(
    @Param('dojoId') dojoId: string,
    @Param('eventId') eventId: string,
    @Body() dto: EventRegistrationSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.configure(dojoId, eventId, req.user.sub, dto);
  }

  @Post('dojos/:dojoId/events/:eventId/registrations/attendance')
  attendance(
    @Param('dojoId') dojoId: string,
    @Param('eventId') eventId: string,
    @Body() dto: EventAttendanceDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.recordAttendance(
      dojoId,
      eventId,
      req.user.sub,
      dto.registrationIds,
    );
  }
}
