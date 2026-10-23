import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { DojoRole } from '@prisma/client';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { ResolveExamDto } from './dto/resolve-exam.dto';
import { ExamCallsService } from './exam-calls.service';

@Controller('dojos/:dojoId')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class ExamBoardController {
  constructor(private readonly examCalls: ExamCallsService) {}

  @Get('exam-rubrics')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  rubrics(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.examCalls.getRubrics(dojoId, req.user.sub);
  }

  @Put('exam-rubrics/:gradeId')
  @DojoRoles(DojoRole.PROFESSOR)
  saveRubric(
    @Param('dojoId') dojoId: string,
    @Param('gradeId') gradeId: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.examCalls.saveRubric(dojoId, gradeId, req.user.sub, body);
  }

  @Get('exam-board')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  listBoard(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.examCalls.listBoard(dojoId, req.user.sub);
  }

  @Post('students/:studentId/exam-call/result')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  resolve(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body() dto: ResolveExamDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.examCalls.resolveResult(
      dojoId,
      studentId,
      req.user.sub,
      dto.result,
      {
        callId: dto.callId,
        requestId: dto.requestId,
        expectedUpdatedAt: dto.expectedUpdatedAt,
        notes: dto.notes,
        scores: dto.scores ? { ...dto.scores } : undefined,
        finalScore: dto.finalScore,
      },
    );
  }
}

@Controller('public/certificates')
export class PublicCertificatesController {
  constructor(private readonly examCalls: ExamCallsService) {}

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get(':code')
  verify(@Param('code') code: string) {
    return this.examCalls.getCertificate(code);
  }
}
