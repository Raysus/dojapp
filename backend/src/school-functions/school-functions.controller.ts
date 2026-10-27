import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRole } from '@prisma/client';
import { SchoolFunctionsService } from './school-functions.service';
import {
  SaveFunctionDto,
  FunctionVersionDto,
  QuickRecordDto,
  JudgeResultDto,
} from './school-functions.dto';
import { TournamentDeskService } from '../tournaments/tournament-desk.service';
import { DeskActionDto } from '../tournaments/tournament-desk.dto';
@Controller('school-functions')
@UseGuards(JwtAuthGuard)
export class FunctionWorkspaceController {
  constructor(
    private readonly functions: SchoolFunctionsService,
    private readonly desk: TournamentDeskService,
  ) {}
  @Get('dojos/:dojoId/calendar') @Header('Cache-Control', 'no-store') calendar(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.functions.calendar(dojoId, req.user.sub);
  }
  @Get('mine') @Header('Cache-Control', 'no-store') mine(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.functions.mine(req.user.sub);
  }
  @Get('dojos/:dojoId/audit') @Header('Cache-Control', 'no-store') audit(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Query('from') from: string,
    @Query('until') until: string,
  ) {
    return this.functions.audit(dojoId, req.user.sub, from, until);
  }
  @Get('dojos/:dojoId/judge/:tournamentId')
  @Header('Cache-Control', 'no-store')
  board(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Param('tournamentId', ParseUUIDPipe) tournamentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.functions.judgeBoard(dojoId, req.user.sub, tournamentId);
  }
  @Get('dojos/:dojoId/judge/:tournamentId/matches/:matchId/desk')
  @Header('Cache-Control', 'no-store')
  history(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Param('tournamentId', ParseUUIDPipe) tournamentId: string,
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.desk.history(dojoId, tournamentId, matchId, req.user.sub);
  }
  @Post('dojos/:dojoId/judge/:tournamentId/matches/:matchId/desk') action(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Param('tournamentId', ParseUUIDPipe) tournamentId: string,
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: DeskActionDto,
  ) {
    return this.desk.action(dojoId, tournamentId, matchId, req.user.sub, body);
  }
  @Post('dojos/:dojoId/judge/:tournamentId/matches/:matchId/result') result(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Param('tournamentId', ParseUUIDPipe) tournamentId: string,
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: JudgeResultDto,
  ) {
    return this.functions.result(
      dojoId,
      req.user.sub,
      tournamentId,
      matchId,
      body,
    );
  }
}
@Controller('dojos/:dojoId/functions')
@UseGuards(JwtAuthGuard)
export class SchoolFunctionsController {
  constructor(private readonly functions: SchoolFunctionsService) {}
  @Get() @Header('Cache-Control', 'no-store') list(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.functions.list(dojoId, req.user.sub);
  }
  @Put() save(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: SaveFunctionDto,
  ) {
    return this.functions.save(dojoId, req.user.sub, body);
  }
  @Post(':id/revoke') revoke(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: FunctionVersionDto,
  ) {
    return this.functions.revoke(dojoId, req.user.sub, id, body);
  }
}
/** These remain teaching operations under the existing school-membership guard. */
@Controller('dojos/:dojoId/quick-records')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class QuickRecordsController {
  constructor(private readonly functions: SchoolFunctionsService) {}
  @Get('people')
  @Header('Cache-Control', 'no-store')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  people(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.functions.classes(dojoId, req.user.sub);
  }
  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Header('Cache-Control', 'no-store')
  list(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Query('studentId') studentId?: string,
  ) {
    return this.functions.notes(dojoId, req.user.sub, studentId);
  }
  @Post() @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR) create(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: QuickRecordDto,
  ) {
    return this.functions.note(dojoId, req.user.sub, body);
  }
}
