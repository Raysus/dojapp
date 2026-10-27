import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { TournamentsModule } from '../tournaments/tournaments.module';
import { SchoolFunctionsService } from './school-functions.service';
import {
  FunctionWorkspaceController,
  SchoolFunctionsController,
  QuickRecordsController,
} from './school-functions.controller';
@Module({
  imports: [PrismaModule, AuthorizationModule, TournamentsModule],
  providers: [SchoolFunctionsService],
  controllers: [
    FunctionWorkspaceController,
    SchoolFunctionsController,
    QuickRecordsController,
  ],
})
export class SchoolFunctionsModule {}
