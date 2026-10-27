import { TournamentDeskService } from './tournament-desk.service';
import {
  TournamentDeskController,
  TournamentScreenController,
} from './tournament-desk.controller';
import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import {
  MyTournamentsController,
  TournamentsController,
} from './tournaments.controller';
import { TournamentsService } from './tournaments.service';

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [
    TournamentsController,
    MyTournamentsController,
    TournamentDeskController,
    TournamentScreenController,
  ],
  providers: [TournamentsService, TournamentDeskService],
  exports: [TournamentsService, TournamentDeskService],
})
export class TournamentsModule {}
