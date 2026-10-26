import { ClassClosureController } from './class-closure.controller';
import { ClassClosureService } from './class-closure.service';
import { MakeupPromotionService } from './makeup-promotion.service';
import { Module } from '@nestjs/common';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { ClassRequestsController } from './class-requests.controller';
import { ClassRequestsService } from './class-requests.service';
import { ClassParticipationController } from './class-participation.controller';
import { ClassParticipationService } from './class-participation.service';

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [
    ClassParticipationController,
    AttendanceController,
    ClassRequestsController,
    ClassClosureController,
  ],
  providers: [
    ClassParticipationService,
    AttendanceService,
    ClassRequestsService,
    MakeupPromotionService,
    ClassClosureService,
  ],
  exports: [AttendanceService],
})
export class AttendanceModule {}
