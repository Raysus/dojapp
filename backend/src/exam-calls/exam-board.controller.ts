import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common'
import { DojoRole } from '@prisma/client'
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
    return this.examCalls.resolveResult(dojoId, studentId, req.user.sub, dto.result, dto.notes)
  }
}
