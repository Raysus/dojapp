import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import { SchoolDayController } from './school-day.controller';
import { SchoolDayService } from './school-day.service';
import { EnrollmentRenewalsService } from './enrollment-renewals.service';
import { SchoolManagementToolsController } from './school-management-tools.controller';
import { ClassIncidentsService } from './class-incidents.service';
import { PassBatchesService } from './pass-batches.service';
import { ScheduledSchoolReportsService } from './scheduled-school-reports.service';

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [SchoolDayController, SchoolManagementToolsController],
  providers: [
    SchoolDayService,
    EnrollmentRenewalsService,
    ClassIncidentsService,
    PassBatchesService,
    ScheduledSchoolReportsService,
  ],
})
export class SchoolDayModule {}
