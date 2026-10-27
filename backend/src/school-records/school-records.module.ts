import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { SchoolRecordsController } from './school-records.controller';
import { SchoolReportsService } from './school-reports.service';
import { StudentContinuityService } from './student-continuity.service';
@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [SchoolRecordsController],
  providers: [SchoolReportsService, StudentContinuityService],
})
export class SchoolRecordsModule {}
