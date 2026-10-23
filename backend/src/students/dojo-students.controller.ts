import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  BadRequestException,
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
import { DojoRole } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { CallExamDto } from '../exam-calls/dto/call-exam.dto';
import { ExamCallsService } from '../exam-calls/exam-calls.service';
import { AssignGradeDto } from './dto/assign-grade.dto';
import {
  CreateStudentDto,
  ImportStudentsDto,
  SetStudentRutDto,
} from './dto/create-student.dto';
import { StudentsService } from './students.service';

/**
 * Professor/Instructor actions over students inside a given dojo.
 */
@Controller('dojos/:dojoId/students')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class DojoStudentsController {
  constructor(
    private readonly studentsService: StudentsService,
    private readonly examCallsService: ExamCallsService,
  ) {}

  /**
   * Create a new student or enroll an existing user as student in this dojo.
   */
  @Post()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  addStudent(
    @Param('dojoId') dojoId: string,
    @Body() dto: CreateStudentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studentsService.addStudentToDojo(dojoId, req.user.sub, dto);
  }

  @Post('import')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  importStudents(
    @Param('dojoId') dojoId: string,
    @Body() dto: ImportStudentsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studentsService.importStudents(dojoId, req.user.sub, dto);
  }

  @Post(':studentId/password-link')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  sendPasswordLink(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studentsService.sendPasswordLink(
      dojoId,
      req.user.sub,
      studentId,
    );
  }

  @Patch(':studentId/rut')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  setStudentRut(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body() dto: SetStudentRutDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studentsService.setStudentRut(
      dojoId,
      req.user.sub,
      studentId,
      dto.rut,
    );
  }

  /**
   * Returns a student's detail (including content progress) for professor/instructor.
   */
  @Get(':studentId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  getStudentDetail(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studentsService.getByIdForProfessor(
      studentId,
      dojoId,
      req.user,
    );
  }

  /**
   * Returns the contents visible for this student in the dojo (global + up to grade).
   * This does NOT depend on progress/unlocks.
   */
  @Get(':studentId/contents')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  getStudentVisibleContents(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studentsService.getVisibleContentsForStudentInDojo(
      studentId,
      dojoId,
      req.user,
    );
  }

  @Post(':studentId/promote')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  promoteStudent(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body('gradeId') gradeId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!gradeId) throw new BadRequestException('gradeId is required');
    return this.studentsService.promoteStudent(
      dojoId,
      studentId,
      gradeId,
      req.user.sub,
    );
  }

  @Patch(':studentId/grade')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  assignGrade(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body() dto: AssignGradeDto,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!dto?.gradeId) throw new BadRequestException('gradeId is required');
    return this.studentsService.assignGradeToStudent(
      req.user.sub,
      dojoId,
      studentId,
      dto.gradeId,
    );
  }

  /**
   * Toggles a content completion for a student.
   * Body: { contentId: string }
   */
  @Post(':studentId/contents/toggle')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  toggleStudentContent(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body('contentId') contentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!contentId) throw new BadRequestException('contentId is required');
    return this.studentsService.toggleStudentContent(
      req.user.sub,
      dojoId,
      studentId,
      contentId,
    );
  }

  @Post(':studentId/exam-call')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  callStudentToExam(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body() dto: CallExamDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.examCallsService.callStudent(
      dojoId,
      studentId,
      req.user.sub,
      dto.targetGradeId,
      dto.notes,
    );
  }

  @Delete(':studentId/exam-call')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  cancelExamCall(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.examCallsService.cancelCall(dojoId, studentId, req.user.sub);
  }
}
