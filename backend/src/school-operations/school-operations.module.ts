import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { SchoolOperationsService } from './school-operations.service';
import { SchoolOperationsController } from './school-operations.controller';
@Module({
  imports: [PrismaModule, AuthorizationModule],
  providers: [SchoolOperationsService],
  controllers: [SchoolOperationsController],
})
export class SchoolOperationsModule {}
