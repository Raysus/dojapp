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

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [
    AttendanceController,
    ClassRequestsController,
    ClassClosureController,
  ],
  providers: [
    AttendanceService,
    ClassRequestsService,
    MakeupPromotionService,
    ClassClosureService,
  ],
  exports: [AttendanceService],
})
export class AttendanceModule {}
