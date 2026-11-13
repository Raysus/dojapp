import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import { SchoolDayController } from './school-day.controller';
import { SchoolDayService } from './school-day.service';
import { EnrollmentRenewalsService } from './enrollment-renewals.service';

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [SchoolDayController],
  providers: [SchoolDayService, EnrollmentRenewalsService],
})
export class SchoolDayModule {}
