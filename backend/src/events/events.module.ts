import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import {
  DojoEventsController,
  StudentEventsController,
} from './events.controller';
import { EventsService } from './events.service';

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [DojoEventsController, StudentEventsController],
  providers: [EventsService],
  exports: [EventsService],
})
export class EventsModule {}
