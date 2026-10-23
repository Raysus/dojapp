import { randomUUID } from 'crypto';
import {
  guardianManaged,
  isManagedEmail,
  isMinor,
  managedEmail,
} from '../authorization/student-access';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  HttpException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as bcrypt from 'bcrypt';
import { CreateStudentDto, ImportStudentsDto } from './dto/create-student.dto';
import { ContentType, DojoRole, UserRole } from '@prisma/client';
import {
  dojoContentWhere,
  isContentInDojoScope,
  studentContentWhere,
} from '../contents/content-visibility';
import { AuthorizationService } from 'src/authorization/authorization.service';
import { StudentProgressHistory } from './dto/student-progress-history.dto';
import { ExamCallsService } from '../exam-calls/exam-calls.service';
import { GradeProgressionService } from '../grades/grade-progression.service';
import { BillingService } from '../billing/billing.service';
import { summarizeAttendance } from '../common/attendance-stats';
import { normalizeRut } from '../common/rut';
import { inAnotherSchool } from '../common/shared-account';
import { isDemoEmail } from '../demo/demo.catalog';
import { GradeRulesService } from '../grade-rules/grade-rules.service';
import {
  PasswordTokensService,
  STAFF_RESET_TTL_HOURS,
  unusablePasswordHash,
} from '../auth/password-tokens.service';

const INVALID_RUT =
  'El RUT no es válido. Revisa el número y el dígito verificador.';

const INVITE_SPACING_MS = 600;

export type ImportRowResult = {
  index: number;
  status: 'created' | 'enrolled' | 'already' | 'error';
  message?: string;
};

function httpMessage(error: HttpException): string {
  const body = error.getResponse();
  if (typeof body === 'string') return body;
  const message = (body as { message?: string | string[] }).message;
  return Array.isArray(message)
    ? message.join('. ')
    : (message ?? error.message);
}

const RUT_TAKEN =
  'Ese RUT ya tiene una cuenta en Dojirapp con otro correo. Pídele a la persona el correo con el que entra y agrégala con ese.';

type StudentContentsByDojo = {
  dojoId: string;
  dojoName: string;
  grade: string;
  contents: {
    id: string;
    title: string;
    type: ContentType;
    url: string | null;
    body: string | null;
    createdAt: Date;
    styleId: string;
    gradeId: string | null;
    createdById: string;
    completed: boolean;
  }[];
};

export type StudentStatsByDojo = {
  dojoId: string;
  dojoName: string;
  grade: string;
  progress: {
    completed: number;
    total: number;
    percentage: number;
  };
  attendance: {
    attendedClasses: number;
    totalClasses: number;
    percentage: number;
  };
  examCall: {
    called: boolean;
    calledAt: string | null;
    targetGrade: string | null;
    targetGradeId: string | null;
    notes: string | null;
  };
  gradeHistory: Array<{
    id: string;
    promotedAt: string;
    fromGrade: string | null;
    toGrade: string;
    promotedBy: string;
    viaExam: boolean;
    certificateCode: string | null;
    finalScore: number | null;
  }>;
  stripes: { count: number; max: number };
  nextGrade: {
    name: string;
    requirementsMet: boolean;
    gaps: string[];
  } | null;
};

@Injectable()
export class StudentsService {
  private readonly logger = new Logger(StudentsService.name);
  private readonly inviteQueue: Array<() => Promise<unknown>> = [];
  private drainingInvites = false;

  constructor(
    private prisma: PrismaService,
    private authz: AuthorizationService,
    private examCalls: ExamCallsService,
    private grades: GradeProgressionService,
    private billing: BillingService,
    private passwordTokens: PasswordTokensService,
    private gradeRules: GradeRulesService,
  ) {}

  getMyInfo(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        studentContents: { select: { contentId: true, completed: true } },
        dojoMemberships: {
          select: {
            role: true,
            dojo: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
  }

  async getByIdForProfessor(
    studentUserId: string,
    dojoId: string,
    authUser: { sub: string; role: UserRole },
  ) {
    // 🔐 permiso real
    await this.authz.assertInstructorInDojo(authUser.sub, dojoId);

    const student = await this.prisma.user.findUnique({
      where: { id: studentUserId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        rut: true,
        createdAt: true,
        studentContents: {
          select: { contentId: true, completed: true },
        },
        studentGrades: {
          where: { dojoId },
          select: {
            grade: { select: { id: true, name: true, order: true } },
          },
        },
        dojoMemberships: {
          where: {
            dojoId,
            role: DojoRole.STUDENT,
          },
          select: { role: true },
        },
      },
    });

    if (!student) {
      throw new NotFoundException('Alumno no encontrado');
    }

    if (!student.dojoMemberships.length) {
      throw new NotFoundException('Alumno no pertenece a esta escuela');
    }

    const [examCall, gradeHistory, examHistory, shared] = await Promise.all([
      this.examCalls.getForStudentInDojo(dojoId, studentUserId),
      this.grades.listHistory(dojoId, studentUserId),
      this.examCalls.listHistory(dojoId, studentUserId),
      inAnotherSchool(this.prisma, studentUserId, dojoId),
    ]);

    return {
      id: student.id,
      name: student.name,
      email: isManagedEmail(student.email) ? null : student.email,
      role: student.role,
      rut: student.rut,
      rutLocked: Boolean(student.rut) && shared,
      createdAt: student.createdAt,
      grade: student.studentGrades[0]?.grade ?? null,
      studentContents: student.studentContents,
      examCall,
      gradeHistory: gradeHistory.map((row) => ({
        id: row.id,
        promotedAt: row.promotedAt.toISOString(),
        fromGrade: row.fromGrade?.name ?? null,
        toGrade: row.toGrade.name,
        promotedBy: row.promotedBy.name,
        viaExam: Boolean(row.examCallId),
        certificateCode: row.examCall?.certificateCode ?? null,
      })),
      examHistory: examHistory.map((row) => ({
        id: row.id,
        status: row.status,
        calledAt: row.calledAt.toISOString(),
        resolvedAt: row.resolvedAt?.toISOString() ?? null,
        targetGrade: row.targetGrade?.name ?? null,
        calledBy: row.calledBy.name,
        resolvedBy: row.resolvedBy?.name ?? null,
        notes: row.notes,
        scores: (row.scores as Record<string, number> | null) ?? null,
        finalScore: row.finalScore,
        certificateCode: row.certificateCode,
        certificateNumber: row.certificateNumber,
      })),
    };
  }

  async promoteStudent(
    dojoId: string,
    studentId: string,
    newGradeId: string,
    performedById: string,
  ) {
    // 1. Validar permisos (profesor/instructor)
    await this.authz.assertDojoRole(performedById, dojoId, [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);

    // 2. Obtener dojo + estilo
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { styleId: true },
    });

    if (!dojo) {
      throw new NotFoundException('La escuela no existe');
    }

    // 3. Verificar que el alumno pertenece a la escuela
    await this.authz.assertStudentInDojo(studentId, dojoId);
    // 4. Obtener UserStyle del alumno
    const userStyle = await this.prisma.userStyle.findUnique({
      where: {
        userId_styleId: {
          userId: studentId,
          styleId: dojo.styleId,
        },
      },
      include: {
        grade: true,
      },
    });

    if (!userStyle) {
      throw new NotFoundException('El alumno no tiene estilo asignado');
    }

    // 5. Obtener nuevo grado
    const newGrade = await this.prisma.grade.findUnique({
      where: { id: newGradeId },
    });

    if (!newGrade || newGrade.styleId !== dojo.styleId) {
      throw new BadRequestException('Grado inválido para este estilo');
    }

    // 6. Validar progresión
    if (newGrade.order <= userStyle.grade.order) {
      throw new BadRequestException(
        'El nuevo grado debe ser superior al actual',
      );
    }

    await this.grades.setCurrentGrade({
      userId: studentId,
      dojoId,
      toGradeId: newGradeId,
      promotedById: performedById,
      notes: 'Promoción manual',
    });

    await this.examCalls.clearPendingForStudent(dojoId, studentId);

    return this.prisma.userStyle.findUnique({
      where: { id: userStyle.id },
      include: { grade: true },
    });
  }

  async updateGrade(
    dojoId: string,
    studentId: string,
    gradeId: string,
    professorId: string,
  ) {
    return this.assignGradeToStudent(professorId, dojoId, studentId, gradeId);
  }

  async getStudentGrade(dojoId: string, studentId: string) {
    return this.prisma.studentGrade.findUnique({
      where: {
        userId_dojoId: {
          userId: studentId,
          dojoId,
        },
      },
      include: {
        grade: true,
      },
    });
  }

  async getForStudent(userId: string) {
    const student = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        dojoMemberships: {
          include: {
            dojo: true,
          },
        },
        studentContents: false,
      },
    });

    if (!student) {
      throw new ForbiddenException('Usuario no encontrado');
    }

    const membership = student.dojoMemberships.find(
      (m) => m.role === DojoRole.STUDENT,
    );

    if (!membership) {
      throw new ForbiddenException('No eres estudiante');
    }

    // 👇 acá luego usas el grado asignado
    const grade = await this.prisma.grade.findFirst({
      where: {
        styleId: membership.dojo.styleId,
        // luego: gradeId del alumno
      },
    });
    if (!grade) {
      throw new ForbiddenException('El estudiante no tiene grado asignado');
    }
    return this.prisma.content.findMany({
      where: {
        AND: [
          dojoContentWhere(membership.dojo),
          { gradeId: grade.id, staffOnly: false },
        ],
      },
      orderBy: {
        title: 'asc',
      },
    });
  }

  async assignGrade(
    professorId: string,
    dojoId: string,
    studentId: string,
    gradeId: string,
  ) {
    return this.assignGradeToStudent(professorId, dojoId, studentId, gradeId);
  }

  async getAvailableContents(userId: string) {
    const studentGrades = await this.prisma.studentGrade.findMany({
      where: { userId },
      include: {
        dojo: { include: { style: true } },
        grade: true,
      },
    });

    const completedIds = new Set(
      (
        await this.prisma.studentContent.findMany({
          where: { userId, completed: true },
          select: { contentId: true },
        })
      ).map((x) => x.contentId),
    );

    const results: StudentContentsByDojo[] = [];

    for (const studentGrade of studentGrades) {
      const contents = await this.prisma.content.findMany({
        where: studentContentWhere(studentGrade.dojo, studentGrade.grade.order),
        orderBy: [{ gradeId: 'asc' }, { title: 'asc' }],
      });

      results.push({
        dojoId: studentGrade.dojo.id,
        dojoName: studentGrade.dojo.name,
        grade: studentGrade.grade.name,
        contents: contents.map((c) => ({
          ...c,
          completed: completedIds.has(c.id),
        })),
      });
    }

    return results;
  }

  /**
   * Student self-service: stats per dojo (progress + attendance).
   *
   * - Progress is computed over the same visible contents as /students/me/contents
   *   (global + up to the student's grade in each dojo).
   * - Attendance is computed over the sessions of the classes the student attends (see summarizeAttendance).
   */
  async getMyStats(userId: string): Promise<StudentStatsByDojo[]> {
    const visible = await this.getAvailableContents(userId);

    // Completed content ids for the user (global across dojos/styles)
    const completedIds = new Set(
      (
        await this.prisma.studentContent.findMany({
          where: { userId, completed: true },
          select: { contentId: true },
        })
      ).map((x) => x.contentId),
    );

    const dojoIds = visible.map((v) => v.dojoId);
    const [sessionsAll, ownPresent] = await Promise.all([
      this.prisma.attendance.groupBy({
        by: ['dojoId', 'date', 'slotId'],
        where: { dojoId: { in: dojoIds } },
      }),
      this.prisma.attendance.findMany({
        where: { dojoId: { in: dojoIds }, userId, present: true },
        select: { dojoId: true, userId: true, date: true, slotId: true },
      }),
    ]);

    const attendanceByDojo = new Map(
      dojoIds.map((dojoId) => [
        dojoId,
        summarizeAttendance(
          sessionsAll.filter((s) => s.dojoId === dojoId),
          ownPresent.filter((r) => r.dojoId === dojoId),
        ).forUser(userId),
      ]),
    );

    const examCallsByDojo = await this.examCalls.getPendingByDojos(
      userId,
      dojoIds,
    );
    const promotions = dojoIds.length
      ? await this.prisma.gradePromotion.findMany({
          where: { userId, dojoId: { in: dojoIds } },
          orderBy: { promotedAt: 'desc' },
          include: {
            fromGrade: { select: { name: true } },
            toGrade: { select: { name: true } },
            promotedBy: { select: { name: true } },
            examCall: { select: { certificateCode: true, finalScore: true } },
          },
        })
      : [];
    const historyByDojo = new Map<string, StudentStatsByDojo['gradeHistory']>();
    for (const row of promotions) {
      const list = historyByDojo.get(row.dojoId) ?? [];
      list.push({
        id: row.id,
        promotedAt: row.promotedAt.toISOString(),
        fromGrade: row.fromGrade?.name ?? null,
        toGrade: row.toGrade.name,
        promotedBy: row.promotedBy.name,
        viaExam: Boolean(row.examCallId),
        certificateCode: row.examCall?.certificateCode ?? null,
        finalScore: row.examCall?.finalScore ?? null,
      });
      historyByDojo.set(row.dojoId, list);
    }

    const evaluations = new Map(
      await Promise.all(
        dojoIds.map(
          async (dojoId) =>
            [
              dojoId,
              (await this.gradeRules.evaluate(dojoId, [userId])).get(userId),
            ] as const,
        ),
      ),
    );

    return visible.map((v) => {
      const evaluation = evaluations.get(v.dojoId);
      const total = v.contents.length;
      const completed = v.contents.filter((c) => completedIds.has(c.id)).length;
      const percentage = total ? Math.round((completed / total) * 100) : 0;

      const ownAttendance = attendanceByDojo.get(v.dojoId);
      const totalClasses = ownAttendance?.total ?? 0;
      const attendedClasses = ownAttendance?.attended ?? 0;
      const attendancePercentage = ownAttendance?.percentage ?? 0;

      return {
        dojoId: v.dojoId,
        dojoName: v.dojoName,
        grade: v.grade,
        progress: {
          completed,
          total,
          percentage,
        },
        attendance: {
          attendedClasses,
          totalClasses,
          percentage: attendancePercentage,
        },
        examCall: examCallsByDojo.get(v.dojoId) ?? {
          called: false,
          calledAt: null,
          targetGrade: null,
          targetGradeId: null,
          notes: null,
        },
        gradeHistory: historyByDojo.get(v.dojoId) ?? [],
        stripes: {
          count: evaluation?.stripes ?? 0,
          max: evaluation?.maxStripes ?? 0,
        },
        nextGrade: evaluation?.nextGrade
          ? {
              name: evaluation.nextGrade.name,
              requirementsMet: evaluation.requirements?.met ?? true,
              gaps: evaluation.requirements?.gaps ?? [],
            }
          : null,
      };
    });
  }
  /**
   * Professor/Instructor helper: list the contents that are visible for a given student in a dojo
   * (global contents + contents up to the student's grade in that dojo).
   *
   * This does NOT depend on progress/unlocks.
   */
  async getVisibleContentsForStudentInDojo(
    studentId: string,
    dojoId: string,
    authUser: { sub: string; role: UserRole },
  ) {
    // Permiso: profesor/instructor en la escuela
    await this.authz.assertDojoRole(authUser.sub, dojoId, [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);

    // Grado del estudiante en esta escuela
    const sg = await this.prisma.studentGrade.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId } },
      include: {
        dojo: true,
        grade: true,
      },
    });

    if (!sg) {
      throw new NotFoundException(
        'El alumno no tiene grado asignado en esta escuela',
      );
    }

    const contents = await this.prisma.content.findMany({
      where: studentContentWhere(sg.dojo, sg.grade.order),
      orderBy: { createdAt: 'desc' },
    });

    return {
      dojoId: sg.dojo.id,
      dojoName: sg.dojo.name,
      grade: sg.grade.name,
      gradeId: sg.grade.id,
      contents,
    };
  }

  async getContentsForStudent(userId: string) {
    return this.getAvailableContents(userId);
  }

  async assignGradeToStudent(
    professorId: string,
    dojoId: string,
    studentId: string,
    gradeId: string,
  ) {
    await this.authz.assertInstructorInDojo(professorId, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);

    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
    });
    if (!dojo) throw new NotFoundException('Dojo not found');

    const grade = await this.prisma.grade.findUnique({
      where: { id: gradeId },
    });
    if (!grade || grade.styleId !== dojo.styleId) {
      throw new BadRequestException(
        'El grado no corresponde al estilo de la escuela',
      );
    }

    return this.grades.setCurrentGrade({
      userId: studentId,
      dojoId,
      toGradeId: gradeId,
      promotedById: professorId,
      notes: 'Cambio de grado',
    });
  }

  async createSnapshot(userId: string, dojoId: string) {
    const studentGrade = await this.prisma.studentGrade.findUnique({
      where: { userId_dojoId: { userId, dojoId } },
      include: {
        grade: true,
        dojo: { select: { id: true, styleId: true, organizationId: true } },
      },
    });

    if (!studentGrade) return;

    const contents = await this.prisma.content.findMany({
      where: studentContentWhere(studentGrade.dojo, studentGrade.grade.order),
      select: { id: true },
    });

    const completed = await this.prisma.studentContent.count({
      where: {
        userId,
        completed: true,
        contentId: { in: contents.map((c) => c.id) },
      },
    });

    const total = contents.length;

    await this.prisma.studentProgressSnapshot.create({
      data: {
        userId,
        dojoId,
        gradeId: studentGrade.gradeId,
        completed,
        total,
        percentage: total ? Math.round((completed / total) * 100) : 0,
      },
    });
  }

  async getStudentHistory(
    professorId: string,
    dojoId: string,
    studentId: string,
  ): Promise<StudentProgressHistory[]> {
    await this.authz.assertInstructorInDojo(professorId, dojoId);

    const snapshots = await this.prisma.studentProgressSnapshot.findMany({
      where: {
        dojoId,
        userId: studentId,
      },
      include: {
        grade: true,
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    return snapshots.map((s) => ({
      date: s.createdAt,
      grade: s.grade?.name ?? null,
      percentage: s.percentage,
      completed: s.completed,
      total: s.total,
    }));
  }

  /**
   * Student self endpoint: mark a content as completed (idempotent).
   */
  async completeContentForStudent(userId: string, contentId: string) {
    const content = await this.prisma.content.findUnique({
      where: { id: contentId },
      include: { grade: true },
    });

    if (!content) {
      throw new NotFoundException('Contenido no existe');
    }

    const studentGrades = await this.prisma.studentGrade.findMany({
      where: {
        userId,
        dojo: { styleId: content.styleId },
      },
      include: {
        grade: true,
        dojo: { select: { id: true, styleId: true, organizationId: true } },
      },
    });

    if (studentGrades.length === 0 || content.staffOnly) {
      throw new ForbiddenException('No tienes acceso a este contenido');
    }

    const canAccess = studentGrades.some((sg) => {
      if (!isContentInDojoScope(content, sg.dojo)) return false;
      if (!content.gradeId) return true;
      if (!sg.grade || !content.grade) return false;
      return content.grade.order <= sg.grade.order;
    });

    if (!canAccess) {
      throw new ForbiddenException('Contenido no disponible para tu grado');
    }

    return this.prisma.studentContent.upsert({
      where: {
        userId_contentId: {
          userId,
          contentId,
        },
      },
      update: { completed: true },
      create: { userId, contentId, completed: true },
    });
  }

  /**
   * Professor/Instructor: toggle completion status for a student on a given dojo.
   */
  async toggleStudentContent(
    performedById: string,
    dojoId: string,
    studentId: string,
    contentId: string,
  ) {
    await this.authz.assertDojoRole(performedById, dojoId, [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);

    await this.authz.assertStudentInDojo(studentId, dojoId);

    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { id: true, styleId: true, organizationId: true },
    });

    if (!dojo) {
      throw new NotFoundException('La escuela no existe');
    }

    const content = await this.prisma.content.findUnique({
      where: { id: contentId },
      select: { id: true, styleId: true, dojoId: true, organizationId: true },
    });

    if (!content) {
      throw new NotFoundException('Contenido no existe');
    }

    if (!isContentInDojoScope(content, dojo)) {
      throw new BadRequestException('Contenido no pertenece a esta escuela');
    }

    const existing = await this.prisma.studentContent.findUnique({
      where: {
        userId_contentId: {
          userId: studentId,
          contentId,
        },
      },
      select: { completed: true },
    });

    const nextCompleted = !(existing?.completed ?? false);

    return this.prisma.studentContent.upsert({
      where: {
        userId_contentId: {
          userId: studentId,
          contentId,
        },
      },
      update: { completed: nextCompleted },
      create: { userId: studentId, contentId, completed: nextCompleted },
    });
  }

  /**
   * Professor/instructor creates a new student or enrolls an existing one in this dojo.
   */
  async addStudentToDojo(
    dojoId: string,
    actorUserId: string,
    dto: CreateStudentDto,
    opts: { deferInvite?: boolean } = {},
  ) {
    await this.authz.assertDojoRole(actorUserId, dojoId, [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);

    const birthDate = dto.birthDate
      ? new Date(`${dto.birthDate}T00:00:00Z`)
      : null;
    if (
      birthDate &&
      (birthDate > new Date() || birthDate.getUTCFullYear() < 1900)
    )
      throw new BadRequestException('Revisa la fecha de nacimiento');
    if (dto.accessMode && !birthDate)
      throw new BadRequestException(
        'Indica la fecha de nacimiento para definir el acceso',
      );
    if (
      dto.accessMode === 'MANAGED' ||
      dto.accessMode === 'SHARED' ||
      isMinor(birthDate)
    ) {
      if (dto.accessMode === 'INDEPENDENT')
        throw new BadRequestException(
          'Los menores necesitan un apoderado responsable',
        );
      return this.addManagedStudent(dojoId, actorUserId, dto);
    }
    const email = dto.email?.trim().toLowerCase();
    if (!email)
      throw new BadRequestException('Indica un correo personal válido');
    if (isManagedEmail(email))
      throw new BadRequestException('Usa un correo personal válido');
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('El nombre es obligatorio');
    if (isDemoEmail(email)) {
      throw new BadRequestException('Ese correo es de la escuela de ejemplo');
    }

    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { id: true, styleId: true, name: true },
    });
    if (!dojo) throw new NotFoundException('La escuela no existe');

    const grade = await this.prisma.grade.findUnique({
      where: { id: dto.gradeId },
      select: { id: true, styleId: true },
    });
    if (!grade || grade.styleId !== dojo.styleId) {
      throw new BadRequestException('Grado no pertenece a la escuela');
    }

    const rut = normalizeRut(dto.rut);
    if (!rut) throw new BadRequestException(INVALID_RUT);

    const [found, rutOwner] = await Promise.all([
      this.prisma.user.findUnique({
        where: { email },
        select: { id: true, email: true, name: true, role: true, rut: true },
      }),
      this.prisma.user.findUnique({ where: { rut }, select: { id: true } }),
    ]);
    if (rutOwner && rutOwner.id !== found?.id)
      throw new ConflictException(RUT_TAKEN);
    if (found?.rut && found.rut !== rut) {
      throw new ConflictException(
        'Ese correo ya está registrado con otro RUT. Revisa los datos.',
      );
    }
    // An account without RUT can only be taken over by a school it already belongs to;
    // otherwise any instructor could attach (and then read and edit) someone else's account.
    const linkedHere =
      found && !found.rut ? await this.isLinkedToDojo(found.id, dojoId) : false;
    if (found && !found.rut && !linkedHere) {
      throw new ConflictException(
        'Ese correo ya tiene una cuenta en Dojirapp. Escríbenos a contacto@dojirapp.cl para sumarla a tu escuela.',
      );
    }
    const currentMembership = found
      ? await this.prisma.dojoMembership.findUnique({
          where: { userId_dojoId: { userId: found.id, dojoId } },
          select: { role: true },
        })
      : null;
    if (currentMembership && currentMembership.role !== DojoRole.STUDENT) {
      throw new ConflictException(
        'Esa persona ya es parte del equipo de esta escuela',
      );
    }
    let user = found
      ? { id: found.id, email: found.email, name: found.name, role: found.role }
      : null;

    await this.billing.assertCanAddStudentSeat(dojoId, user?.id);

    let invitation: 'sent' | 'failed' | 'pending' | null = null;
    if (!user) {
      const temporary = dto.password?.trim();
      if (!temporary && !this.passwordTokens.mailEnabled) {
        throw new BadRequestException(
          'El envío de correos no está activo: define una contraseña temporal (mín. 6 caracteres).',
        );
      }
      if (!temporary) await this.passwordTokens.assertSchoolCanInvite(dojoId);
      const passwordHash = temporary
        ? await bcrypt.hash(temporary, 10)
        : await unusablePasswordHash();
      user = await this.prisma.user.create({
        data: {
          email,
          name,
          password: passwordHash,
          role: UserRole.STUDENT,
          mustChangePassword: Boolean(temporary),
          rut,
          birthDate,
        },
        select: { id: true, email: true, name: true, role: true },
      });
      if (opts.deferInvite) {
        invitation = 'pending';
      } else if (!temporary) {
        invitation = (await this.passwordTokens.sendInvite(user, dojo.name))
          ? 'sent'
          : 'failed';
      }
    } else {
      if (user.role === UserRole.ADMIN) {
        throw new BadRequestException(
          'No se puede agregar un administrador como alumno',
        );
      }
      // The account belongs to the person, not to this school: keep its name. Reaching this point
      // means the RUT matched or the account is already linked here (see linkedHere above).
      if (linkedHere || user.role === UserRole.GUARDIAN) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: {
            ...(linkedHere ? { rut } : {}),
            ...(user.role === UserRole.GUARDIAN
              ? { role: UserRole.STUDENT }
              : {}),
          },
          select: { id: true, email: true, name: true, role: true },
        });
      }
    }

    if (!currentMembership) {
      await this.prisma.dojoMembership.create({
        data: { userId: user.id, dojoId, role: DojoRole.STUDENT },
      });
    }

    await this.grades.setCurrentGrade({
      userId: user.id,
      dojoId,
      toGradeId: dto.gradeId,
      promotedById: actorUserId,
      notes: 'Alta en la escuela',
    });

    return { ...user, invitation };
  }

  private async addManagedStudent(
    dojoId: string,
    actorId: string,
    dto: CreateStudentDto,
  ) {
    const guardian = dto.guardian;
    if (!guardian || !guardian.name.trim())
      throw new BadRequestException(
        'Completa los datos del apoderado responsable',
      );
    if (!dto.birthDate)
      throw new BadRequestException('Indica la fecha de nacimiento');
    const rut = normalizeRut(dto.rut);
    if (!rut) throw new BadRequestException(INVALID_RUT);
    const birthDate = new Date(`${dto.birthDate}T00:00:00Z`);
    const email = guardian.email.trim().toLowerCase();
    if (isDemoEmail(email) || isManagedEmail(email))
      throw new BadRequestException('Usa el correo personal del apoderado');
    const mode = dto.accessMode === 'SHARED' ? 'SHARED' : 'MANAGED';
    if (mode === 'SHARED' && !this.passwordTokens.mailEnabled)
      throw new BadRequestException(
        'El acceso compartido necesita el envío de correos para invitar al alumno',
      );
    const childId = randomUUID();
    const childEmail =
      mode === 'MANAGED'
        ? managedEmail(childId)
        : dto.email?.trim().toLowerCase();
    if (
      !childEmail ||
      childEmail === email ||
      (mode === 'SHARED' &&
        (isDemoEmail(childEmail) || isManagedEmail(childEmail)))
    )
      throw new BadRequestException(
        'El alumno necesita un correo propio distinto al del apoderado para acceso compartido',
      );
    const temporary = guardian.password?.trim();
    if (!temporary && !this.passwordTokens.mailEnabled)
      throw new BadRequestException(
        'Define una contraseña temporal para el apoderado o configura el envío de correos',
      );
    if (!temporary) await this.passwordTokens.assertSchoolCanInvite(dojoId);
    const password = await unusablePasswordHash();
    const parentPassword = temporary
      ? await bcrypt.hash(temporary, 10)
      : password;
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR UPDATE`;
      const dojo = await tx.dojo.findUniqueOrThrow({
        where: { id: dojoId },
        select: { styleId: true, name: true },
      });
      const grade = await tx.grade.findUnique({ where: { id: dto.gradeId } });
      if (!grade || grade.styleId !== dojo.styleId)
        throw new BadRequestException('Grado no pertenece a la escuela');
      if (await tx.user.findUnique({ where: { rut } }))
        throw new ConflictException(
          'Este RUT ya tiene un perfil. Revisa la ficha existente para conservar el historial.',
        );
      if (
        mode === 'SHARED' &&
        (await tx.user.findUnique({ where: { email: childEmail } }))
      )
        throw new ConflictException('El correo del alumno ya tiene una cuenta');
      await this.billing.assertCanAddStudentSeat(dojoId, undefined, tx);
      let parent = await tx.user.findUnique({ where: { email } });
      const newParent = !parent;
      if (
        parent &&
        (parent.role === 'ADMIN' ||
          (guardianManaged(parent) && parent.accessMode !== 'INDEPENDENT') ||
          isMinor(parent.birthDate))
      )
        throw new BadRequestException(
          'La cuenta del apoderado necesita acceso propio de adulto',
        );
      if (!parent)
        parent = await tx.user.create({
          data: {
            email,
            name: guardian.name.trim(),
            password: parentPassword,
            role: 'GUARDIAN',
            mustChangePassword: Boolean(temporary),
          },
        });
      const child = await tx.user.create({
        data: {
          id: childId,
          email: childEmail,
          name: dto.name.trim(),
          rut,
          birthDate,
          accessMode: mode,
          password,
          role: 'STUDENT',
        },
      });
      await tx.dojoMembership.create({
        data: { dojoId, userId: childId, role: 'STUDENT' },
      });
      await tx.studentGrade.create({
        data: { dojoId, userId: childId, gradeId: grade.id },
      });
      await tx.userStyle.create({
        data: { userId: childId, styleId: dojo.styleId, gradeId: grade.id },
      });
      await tx.gradePromotion.create({
        data: {
          userId: childId,
          dojoId,
          toGradeId: grade.id,
          promotedById: actorId,
          notes: 'Alta pendiente de autorizaciones',
        },
      });
      await tx.guardianLink.create({
        data: {
          guardianId: parent.id,
          studentId: childId,
          dojoId,
          relation: guardian.relation?.trim() || null,
          paymentResponsible: true,
          createdById: actorId,
        },
      });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'STUDENT_ACCESS',
          entityId: childId,
          action: 'MANAGED_PROFILE_CREATED',
          summary: `Perfil ${mode} creado; autorizaciones obligatorias pendientes`,
        },
      });
      return { child, parent, newParent, dojo };
    });
    let invitation: 'sent' | 'failed' | null = null;
    if (result.newParent && !temporary)
      invitation = (await this.passwordTokens.sendInvite(
        result.parent,
        result.dojo.name,
        result.child.name,
      ))
        ? 'sent'
        : 'failed';
    if (
      mode === 'SHARED' &&
      !(await this.passwordTokens.sendInvite(result.child, result.dojo.name))
    )
      invitation = 'failed';
    return {
      ...result.child,
      email: result.parent.email,
      invitation,
      managed: true,
    };
  }

  /**
   * Enrolls a batch from a spreadsheet. Each row goes through addStudentToDojo, so the same
   * checks apply; one bad row never stops the rest.
   */
  async importStudents(
    dojoId: string,
    actorUserId: string,
    dto: ImportStudentsDto,
  ) {
    await this.authz.assertDojoRole(actorUserId, dojoId, [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);
    if (!this.passwordTokens.mailEnabled) {
      throw new ServiceUnavailableException(
        'El envío de correos no está activo: agrega a los alumnos uno por uno.',
      );
    }
    await this.passwordTokens.assertSchoolCanInvite(dojoId);
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { name: true },
    });
    if (!dojo) throw new NotFoundException('La escuela no existe');

    const seen = new Set<string>();
    const results: ImportRowResult[] = [];
    const invites: { id: string; email: string; name: string }[] = [];

    for (const [index, row] of dto.rows.entries()) {
      const email = row.email.trim().toLowerCase();
      const rut = normalizeRut(row.rut);
      const keys = [`e:${email}`, ...(rut ? [`r:${rut}`] : [])];
      if (keys.some((key) => seen.has(key))) {
        results.push({
          index,
          status: 'error',
          message: 'Está repetido en el archivo.',
        });
        continue;
      }
      keys.forEach((key) => seen.add(key));

      const member = await this.prisma.user.findUnique({
        where: { email },
        select: {
          dojoMemberships: { where: { dojoId }, select: { role: true } },
        },
      });
      if (member?.dojoMemberships.length) {
        results.push({ index, status: 'already' });
        continue;
      }

      try {
        const added = await this.addStudentToDojo(
          dojoId,
          actorUserId,
          { name: row.name, email, rut: row.rut, gradeId: row.gradeId },
          { deferInvite: true },
        );
        if (added.invitation === 'pending')
          invites.push({ id: added.id, email: added.email, name: added.name });
        results.push({
          index,
          status: added.invitation === 'pending' ? 'created' : 'enrolled',
        });
      } catch (error) {
        const message =
          error instanceof HttpException
            ? httpMessage(error)
            : 'No se pudo agregar. Intenta de nuevo.';
        if (!(error instanceof HttpException)) {
          this.logger.warn(
            `Import row failed in ${dojoId}: ${(error as Error).message}`,
          );
        }
        results.push({ index, status: 'error', message });
      }
    }

    if (dto.sendInvites) {
      for (const user of invites) this.queueInvite(user, dojo.name);
    }
    return { results, invitesQueued: dto.sendInvites ? invites.length : 0 };
  }

  /** One invitation at a time, so a big import stays under the mail provider's rate limit. */
  private queueInvite(
    user: { id: string; email: string; name: string },
    schoolName: string,
  ) {
    this.inviteQueue.push(() =>
      this.passwordTokens.sendInvite(user, schoolName),
    );
    if (!this.drainingInvites) void this.drainInvites();
  }

  private async drainInvites() {
    this.drainingInvites = true;
    try {
      for (
        let job = this.inviteQueue.shift();
        job;
        job = this.inviteQueue.shift()
      ) {
        await job().catch((error) =>
          this.logger.warn(`Import invite failed: ${(error as Error).message}`),
        );
        await new Promise((resolve) => setTimeout(resolve, INVITE_SPACING_MS));
      }
    } finally {
      this.drainingInvites = false;
    }
  }

  /**
   * Emails the student a single-use link: an invitation if they never signed in, a reset otherwise.
   */
  async sendPasswordLink(
    dojoId: string,
    actorUserId: string,
    studentId: string,
  ) {
    const profile = await this.prisma.user.findUnique({
      where: { id: studentId },
      select: { accessMode: true },
    });
    if (profile?.accessMode === 'MANAGED')
      throw new BadRequestException(
        'Este alumno entra mediante su apoderado. Reenvía la invitación desde Apoderados.',
      );
    await this.authz.assertDojoRole(actorUserId, dojoId, [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);
    if (!this.passwordTokens.mailEnabled) {
      throw new ServiceUnavailableException(
        'El envío de correos no está activo todavía.',
      );
    }
    await this.passwordTokens.assertSchoolCanInvite(dojoId);

    const membership = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId } },
      select: {
        role: true,
        dojo: { select: { name: true } },
        user: {
          select: { id: true, email: true, name: true, role: true, rut: true },
        },
      },
    });
    if (!membership || membership.role !== DojoRole.STUDENT) {
      throw new NotFoundException('Alumno no encontrado en esta escuela');
    }
    if (membership.user.role !== UserRole.STUDENT) {
      throw new BadRequestException(
        'Solo se puede enviar el enlace a cuentas de alumno',
      );
    }

    const hasSignedIn =
      (await this.prisma.refreshToken.count({ where: { userId: studentId } })) >
      0;
    if (!hasSignedIn && !membership.user.rut) {
      throw new BadRequestException(
        'Falta el RUT del alumno. Agrégalo en su ficha antes de enviar la invitación.',
      );
    }
    const sent = hasSignedIn
      ? await this.passwordTokens.sendReset(
          membership.user,
          STAFF_RESET_TTL_HOURS * 60,
        )
      : await this.passwordTokens.sendInvite(
          membership.user,
          membership.dojo.name,
        );
    if (!sent) {
      throw new ServiceUnavailableException(
        'No se pudo enviar el correo. Intenta de nuevo en unos minutos.',
      );
    }
    return {
      ok: true,
      kind: hasSignedIn ? 'reset' : 'invite',
      email: membership.user.email,
    };
  }

  /**
   * Already a member of this school, or a guardian-only account that follows children here and
   * nowhere else (any school can link a guardian, so links elsewhere mean someone else's account).
   */
  private async isLinkedToDojo(userId: string, dojoId: string) {
    const [membership, user, linkDojos] = await Promise.all([
      this.prisma.dojoMembership.findUnique({
        where: { userId_dojoId: { userId, dojoId } },
        select: { role: true },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      }),
      this.prisma.guardianLink.findMany({
        where: { guardianId: userId },
        select: { dojoId: true },
        distinct: ['dojoId'],
      }),
    ]);
    if (membership) return true;
    return (
      user?.role === UserRole.GUARDIAN &&
      linkDojos.length > 0 &&
      linkDojos.every((link) => link.dojoId === dojoId)
    );
  }

  async setStudentRut(
    dojoId: string,
    actorUserId: string,
    studentId: string,
    input: string,
  ) {
    await this.authz.assertDojoRole(actorUserId, dojoId, [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);
    const membership = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId } },
      select: { role: true },
    });
    if (!membership || membership.role !== DojoRole.STUDENT) {
      throw new NotFoundException('Alumno no encontrado en esta escuela');
    }

    const rut = normalizeRut(input);
    if (!rut) throw new BadRequestException(INVALID_RUT);
    const [owner, student, shared] = await Promise.all([
      this.prisma.user.findUnique({ where: { rut }, select: { id: true } }),
      this.prisma.user.findUnique({
        where: { id: studentId },
        select: { rut: true },
      }),
      inAnotherSchool(this.prisma, studentId, dojoId),
    ]);
    if (student?.rut === rut) return { rut };
    if (student?.rut && shared) {
      throw new ForbiddenException(
        'Este alumno también está en otra escuela, así que su RUT no se puede cambiar desde aquí. Escríbenos a contacto@dojirapp.cl si hay un error.',
      );
    }
    if (owner && owner.id !== studentId) {
      throw new ConflictException(
        'Ese RUT ya está en otra cuenta de Dojirapp. Revisa el número.',
      );
    }

    await this.prisma.user.update({ where: { id: studentId }, data: { rut } });
    return { rut };
  }
}
