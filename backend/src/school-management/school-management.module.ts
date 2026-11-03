import { SurveyNotificationsService } from './survey-notifications.service';
import { PlanningService } from './planning.service';
import { CareService } from './care.service';
import { StudentDocumentsService } from './student-documents.service';
import { GroupChangesService } from './group-changes.service';
import { MaintenanceService } from './maintenance.service';
import { MaintenanceController } from './maintenance.controller';
import { SurveysService } from './surveys.service';
import {
  SurveysController,
  FamilySurveysController,
} from './surveys.controller';
import {
  ContinuityController,
  BranchComparisonController,
  StudentContinuityController,
  DocumentNoticesController,
} from './continuity.controller';
import { FollowUpsModule } from '../follow-ups/follow-ups.module';
import { ExtensionsService } from './extensions.service';
import {
  ExtensionsController,
  PublicTrialController,
} from './extensions.controller';
import { InventoryAlertsService } from './inventory-alerts.service';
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
  imports: [
    FollowUpsModule,
    PrismaModule,
    AuthorizationModule,
    GuardiansModule,
    PushModule,
  ],
  controllers: [
    MaintenanceController,
    SurveysController,
    FamilySurveysController,
    ContinuityController,
    BranchComparisonController,
    StudentContinuityController,
    DocumentNoticesController,
    ExtensionsController,
    PublicTrialController,
    ManagementController,
    EnrollmentExtrasController,
    PublicDocumentsController,
    BroadcastController,
    CalendarSubscriptionsController,
    CalendarFeedController,
  ],
  exports: [StudentDocumentsService],
  providers: [
    MaintenanceService,
    SurveysService,
    SurveyNotificationsService,
    PlanningService,
    CareService,
    StudentDocumentsService,
    GroupChangesService,
    ExtensionsService,
    InventoryAlertsService,
    ManagementService,
    EnrollmentExtrasService,
    BroadcastService,
    CalendarSubscriptionsService,
  ],
})
export class SchoolManagementModule {}
