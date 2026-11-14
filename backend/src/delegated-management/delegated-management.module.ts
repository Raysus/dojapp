import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { EnrollmentModule } from '../enrollment/enrollment.module';
import { PrismaModule } from '../prisma/prisma.module';
import { SchoolManagementModule } from '../school-management/school-management.module';
import { DelegatedManagementController } from './delegated-management.controller';
import { DelegatedManagementService } from './delegated-management.service';
@Module({
  imports: [
    AuthorizationModule,
    PrismaModule,
    SchoolManagementModule,
    EnrollmentModule,
  ],
  controllers: [DelegatedManagementController],
  providers: [DelegatedManagementService],
})
export class DelegatedManagementModule {}
