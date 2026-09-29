import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { DojoRole } from '@prisma/client'
import { Public } from '../auth/decorators/public.decorator'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator'
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard'
import { ResolveExamDto } from './dto/resolve-exam.dto'
import { ExamCallsService } from './exam-calls.service'

@Controller('dojos/:dojoId')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class ExamBoardController {
  constructor(private readonly examCalls: ExamCallsService) {}

  @Get('exam-board')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  listBoard(@Param('dojoId') dojoId: string, @Req() req) {
    return this.examCalls.listBoard(dojoId, req.user.sub)
  }

  @Post('students/:studentId/exam-call/result')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  resolve(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body() dto: ResolveExamDto,
    @Req() req,
  ) {
    return this.examCalls.resolveResult(dojoId, studentId, req.user.sub, dto.result, {
      notes: dto.notes,
      scores: dto.scores ? { ...dto.scores } : undefined,
      finalScore: dto.finalScore,
    })
  }
}

@Controller('public/certificates')
export class PublicCertificatesController {
  constructor(private readonly examCalls: ExamCallsService) {}

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get(':code')
  verify(@Param('code') code: string) {
    return this.examCalls.getCertificate(code)
  }
}
