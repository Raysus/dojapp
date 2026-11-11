import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import {
  DojoEventsController,
  StudentEventsController,
} from './events.controller';
import { EventsService } from './events.service';
import { EventRegistrationsController } from './event-registrations.controller';
import { EventRegistrationsService } from './event-registrations.service';

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [
    DojoEventsController,
    StudentEventsController,
    EventRegistrationsController,
  ],
  providers: [EventsService, EventRegistrationsService],
  exports: [EventsService],
})
export class EventsModule {}
