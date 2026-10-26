import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { SchoolOperationsService } from './school-operations.service';
import { SchoolOperationsController } from './school-operations.controller';
import { ClassVacationsService } from './class-vacations.service';
import { ClassVacationsController } from './class-vacations.controller';
@Module({
  imports: [PrismaModule, AuthorizationModule],
  providers: [SchoolOperationsService, ClassVacationsService],
  controllers: [SchoolOperationsController, ClassVacationsController],
})
export class SchoolOperationsModule {}
