import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Put,
  Req,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ExamTheoryService } from './exam-theory.service';

@Controller('dojos/:dojoId/exam-theory')
@UseGuards(JwtAuthGuard)
export class ExamTheoryController {
  constructor(private readonly theory: ExamTheoryService) {}
  @Get('insights') @Header('Cache-Control', 'no-store') insights(
    @Param('dojoId') dojo: string,
    @Req() req: AuthenticatedRequest,
    @Query('from') from: string,
    @Query('until') until: string,
    @Query('gradeId') gradeId?: string,
  ) {
    return this.theory.insights(dojo, req.user.sub, from, until, gradeId);
  }
  @Get('settings')
  @Header('Cache-Control', 'no-store')
  settings(@Param('dojoId') dojo: string, @Req() req: AuthenticatedRequest) {
    return this.theory.settings(dojo, req.user.sub);
  }
  @Put('settings') saveSettings(
    @Param('dojoId') dojo: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.theory.saveSettings(dojo, req.user.sub, body);
  }
  @Put('questionnaires/:gradeId') saveQuestionnaire(
    @Param('dojoId') dojo: string,
    @Param('gradeId') grade: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.theory.saveQuestionnaire(dojo, grade, req.user.sub, body);
  }
  @Get('students/:studentId')
  @Header('Cache-Control', 'no-store')
  view(
    @Param('dojoId') dojo: string,
    @Param('studentId') student: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.theory.view(dojo, student, req.user.sub);
  }
  @Post('students/:studentId/calls/:callId/attempts')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  start(
    @Param('dojoId') dojo: string,
    @Param('studentId') student: string,
    @Param('callId') call: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.theory.start(dojo, student, call, req.user.sub);
  }
  @Put('students/:studentId/attempts/:attemptId')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  draft(
    @Param('dojoId') dojo: string,
    @Param('studentId') student: string,
    @Param('attemptId') attempt: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.theory.saveAttempt(
      dojo,
      student,
      attempt,
      req.user.sub,
      body,
      false,
    );
  }
  @Post('students/:studentId/attempts/:attemptId/submit')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  submit(
    @Param('dojoId') dojo: string,
    @Param('studentId') student: string,
    @Param('attemptId') attempt: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.theory.saveAttempt(
      dojo,
      student,
      attempt,
      req.user.sub,
      body,
      true,
    );
  }
}
