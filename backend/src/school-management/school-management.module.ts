import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { GuardiansModule } from '../guardians/guardians.module';
import { PushModule } from '../push/push.module';
import { ManagementService } from './management.service';
import { EnrollmentExtrasService } from './enrollment-extras.service';
import { BroadcastService } from './broadcast.service';
import { CalendarSubscriptionsService } from './calendar-subscriptions.service';
import {
  ManagementController,
  EnrollmentExtrasController,
  PublicDocumentsController,
  BroadcastController,
  CalendarSubscriptionsController,
  CalendarFeedController,
} from './management.controller';
@Module({
  imports: [PrismaModule, AuthorizationModule, GuardiansModule, PushModule],
  controllers: [
    ManagementController,
    EnrollmentExtrasController,
    PublicDocumentsController,
    BroadcastController,
    CalendarSubscriptionsController,
    CalendarFeedController,
  ],
  providers: [
    ManagementService,
    EnrollmentExtrasService,
    BroadcastService,
    CalendarSubscriptionsService,
  ],
})
export class SchoolManagementModule {}
