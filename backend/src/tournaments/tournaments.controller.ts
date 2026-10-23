import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { Roles } from '../authorization/decorators/roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import {
  AddEntriesDto,
  CategoryDto,
  CreateTournamentDto,
  GenerateBracketDto,
  MatchResultDto,
  MatchOperationDto,
  UpdateEntryDto,
  UpdateTournamentDto,
} from './dto/tournaments.dto';
import { TournamentsService } from './tournaments.service';

const STAFF = [DojoRole.PROFESSOR, DojoRole.INSTRUCTOR];

@Controller('dojos/:dojoId')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class TournamentsController {
  constructor(private readonly tournaments: TournamentsService) {}

  @Get('tournaments')
  @DojoRoles(...STAFF)
  list(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.tournaments.list(dojoId, req.user.sub);
  }

  @Post('tournaments')
  @DojoRoles(...STAFF)
  create(
    @Param('dojoId') dojoId: string,
    @Body() dto: CreateTournamentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.create(dojoId, req.user.sub, dto);
  }

  @Get('tournaments/:id')
  @DojoRoles(...STAFF)
  detail(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.detail(dojoId, id, req.user.sub);
  }

  @Patch('tournaments/:id')
  @DojoRoles(...STAFF)
  update(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Body() dto: UpdateTournamentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.update(dojoId, id, req.user.sub, dto);
  }

  @Delete('tournaments/:id')
  @DojoRoles(DojoRole.PROFESSOR)
  remove(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.remove(dojoId, id, req.user.sub);
  }

  @Post('tournaments/:id/categories')
  @DojoRoles(...STAFF)
  addCategory(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Body() dto: CategoryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.addCategory(dojoId, id, req.user.sub, dto);
  }

  @Patch('tournaments/:id/categories/:categoryId')
  @DojoRoles(...STAFF)
  updateCategory(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Param('categoryId') categoryId: string,
    @Body() dto: CategoryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.updateCategory(
      dojoId,
      id,
      categoryId,
      req.user.sub,
      dto,
    );
  }

  @Delete('tournaments/:id/categories/:categoryId')
  @DojoRoles(...STAFF)
  removeCategory(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Param('categoryId') categoryId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.removeCategory(
      dojoId,
      id,
      categoryId,
      req.user.sub,
    );
  }

  @Post('tournaments/:id/categories/:categoryId/bracket')
  @DojoRoles(...STAFF)
  generateBracket(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Param('categoryId') categoryId: string,
    @Body() dto: GenerateBracketDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.generateBracket(
      dojoId,
      id,
      categoryId,
      req.user.sub,
      dto.force,
    );
  }

  @Post('tournaments/:id/entries')
  @DojoRoles(...STAFF)
  addEntries(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Body() dto: AddEntriesDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.addEntries(dojoId, id, req.user.sub, dto);
  }

  @Patch('tournaments/:id/entries/:entryId')
  @DojoRoles(...STAFF)
  updateEntry(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Param('entryId') entryId: string,
    @Body() dto: UpdateEntryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.updateEntry(dojoId, id, entryId, req.user.sub, dto);
  }

  @Delete('tournaments/:id/entries/:entryId')
  @DojoRoles(...STAFF)
  removeEntry(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Param('entryId') entryId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.removeEntry(dojoId, id, entryId, req.user.sub);
  }

  @Patch('tournaments/:id/matches/:matchId')
  @DojoRoles(...STAFF)
  setMatchResult(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Param('matchId') matchId: string,
    @Body() dto: MatchResultDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.setMatchResult(
      dojoId,
      id,
      matchId,
      req.user.sub,
      dto,
    );
  }

  @Get('students/:studentId/tournaments')
  @DojoRoles(...STAFF)
  studentResults(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.studentResults(dojoId, studentId, req.user.sub);
  }

  @Patch('tournaments/:id/matches/:matchId/operation')
  @DojoRoles(...STAFF)
  operation(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Param('matchId') matchId: string,
    @Body() dto: MatchOperationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.tournaments.operateMatch(
      dojoId,
      id,
      matchId,
      req.user.sub,
      dto,
    );
  }
}

@Controller('students/me/tournaments')
@UseGuards(JwtAuthGuard)
export class MyTournamentsController {
  constructor(private readonly tournaments: TournamentsService) {}

  @Get()
  @Roles(UserRole.STUDENT)
  mine(@Req() req: AuthenticatedRequest) {
    return this.tournaments.myResults(req.user.sub);
  }

  @Get('calls')
  @Roles(UserRole.STUDENT)
  calls(@Req() req: AuthenticatedRequest) {
    return this.tournaments.myCalls(req.user.sub);
  }
}
