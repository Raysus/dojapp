import { ContentsModule } from '../contents/contents.module';
import { BudoModule } from '../budo/budo.module';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { ConsentsModule } from '../consents/consents.module';
import { EventsModule } from '../events/events.module';
import { FeesModule } from '../fees/fees.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ScheduleModule } from '../schedule/schedule.module';
import { StudentsModule } from '../students/students.module';
import { TournamentsModule } from '../tournaments/tournaments.module';
import {
  GuardiansController,
  MyChildrenController,
} from './guardians.controller';
import { GuardiansService } from './guardians.service';

@Module({
  imports: [
    PrismaModule,
    ContentsModule,
    BudoModule,
    AuthModule,
    AuthorizationModule,
    StudentsModule,
    ScheduleModule,
    EventsModule,
    ConsentsModule,
    TournamentsModule,
    FeesModule,
  ],
  controllers: [GuardiansController, MyChildrenController],
  providers: [GuardiansService],
  exports: [GuardiansService],
})
export class GuardiansModule {}
