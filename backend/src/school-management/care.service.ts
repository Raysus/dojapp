import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { FollowUpsService } from '../follow-ups/follow-ups.service';
import { CareCaseDto } from './continuity.dto';
import {
  schoolLock,
  staffAccess,
  validDay,
  continuityAudit,
} from './continuity-access';
import { nowInChile } from '../schedule/schedule.util';
@Injectable()
export class CareService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly followups: FollowUpsService,
  ) {}
  async board(dojoId: string, actorId: string) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    const [base, alerts, cases, staff] = await Promise.all([
      this.followups.list(dojoId, actorId),
      this.followups.attendanceAlerts(dojoId, actorId),
      this.prisma.careCase.findMany({
        where: {
          dojoId,
          student: { dojoMemberships: { some: { dojoId, role: 'STUDENT' } } },
        },
        include: { student: { select: { name: true } } },
      }),
      this.prisma.dojoMembership.findMany({
        where: { dojoId, role: { in: ['PROFESSOR', 'INSTRUCTOR'] } },
        select: { userId: true, user: { select: { name: true } } },
      }),
    ]);
    const people = new Map<
      string,
      { studentId: string; name: string; signals: string[] }
    >();
    const add = (id: string, name: string, signal: string) => {
      const r = people.get(id) ?? { studentId: id, name, signals: [] };
      if (signal) r.signals.push(signal);
      people.set(id, r);
    };
    base.beginners
      .filter((r) => r.atRisk)
      .forEach((r) =>
        add(r.userId, r.name, 'Primeras semanas con poca asistencia'),
      );
    base.inactive.forEach((r) =>
      add(
        r.userId,
        r.name,
        '14 días sin asistencia, sin contar cierres de la escuela',
      ),
    );
    alerts.items.forEach((r) =>
      add(
        r.userId,
        r.name,
        r.consecutiveAlert
          ? `${r.consecutive} días de clase registrados con ausencia sin justificar`
          : `${r.percentage}% de asistencia en registros recientes`,
      ),
    );
    cases.forEach((c) => add(c.studentId, c.student.name, ''));
    const contacts = await this.prisma.studentFollowUp.findMany({
      where: { dojoId, userId: { in: [...people.keys()] } },
      orderBy: { contactedAt: 'desc' },
      distinct: ['userId'],
      select: {
        userId: true,
        contactedAt: true,
        note: true,
        contactedBy: { select: { name: true } },
      },
    });
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    return {
      today: nowInChile().date,
      staff: staff.map((s) => ({ id: s.userId, name: s.user.name })),
      items: [...people.values()]
        .map((p) => ({
          ...p,
          case: cases.find((c) => c.studentId === p.studentId) ?? null,
          lastContact: contacts.find((c) => c.userId === p.studentId) ?? null,
        }))
        .sort(
          (a, b) =>
            (a.case?.nextContactDate?.getTime() ?? Infinity) -
              (b.case?.nextContactDate?.getTime() ?? Infinity) ||
            a.name.localeCompare(b.name, 'es'),
        ),
    };
  }
  async history(dojoId: string, actorId: string, studentId: string) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);
    return this.prisma.studentFollowUp.findMany({
      where: { dojoId, userId: studentId },
      orderBy: { contactedAt: 'desc' },
      take: 30,
      select: {
        id: true,
        contactedAt: true,
        note: true,
        contactedBy: { select: { name: true } },
      },
    });
  }
  async save(
    dojoId: string,
    actorId: string,
    studentId: string,
    b: CareCaseDto,
  ) {
    if (b.actionNote.trim().length < 3)
      throw new BadRequestException('Describe la próxima acción o el cierre');
    if (b.status === 'RESOLVED' && !b.outcome)
      throw new BadRequestException('Indica el resultado del seguimiento');
    if (b.status !== 'RESOLVED' && !b.nextContactDate)
      throw new BadRequestException('Indica cuándo revisar el caso');
    const date =
      b.status === 'RESOLVED' ? null : validDay(b.nextContactDate!, true);
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actorId);
      if (
        !(await tx.dojoMembership.findFirst({
          where: { dojoId, userId: studentId, role: 'STUDENT' },
        }))
      )
        throw new NotFoundException('Alumno no matriculado');
      if (
        b.ownerId &&
        !(await tx.dojoMembership.findFirst({
          where: {
            dojoId,
            userId: b.ownerId,
            role: { in: ['PROFESSOR', 'INSTRUCTOR'] },
          },
        }))
      )
        throw new BadRequestException(
          'El responsable debe pertenecer al equipo docente',
        );
      const old = await tx.careCase.findUnique({
        where: { dojoId_studentId: { dojoId, studentId } },
      });
      if ((old?.updatedAt.toISOString() ?? undefined) !== b.expectedUpdatedAt)
        throw new ConflictException('El caso cambió. Actualiza la bandeja.');
      const data = {
        status: b.status,
        ownerId: b.ownerId ?? null,
        nextContactDate: date,
        actionNote: b.actionNote.trim(),
        outcome: b.status === 'RESOLVED' ? b.outcome : null,
      };
      const row = await tx.careCase.upsert({
        where: { dojoId_studentId: { dojoId, studentId } },
        create: { dojoId, studentId, ...data },
        update: data,
      });
      if (b.contactNote?.trim())
        await tx.studentFollowUp.create({
          data: {
            dojoId,
            userId: studentId,
            contactedById: actorId,
            note: b.contactNote.trim(),
          },
        });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'CareCase',
        row.id,
        'CARE_CASE_SAVED',
        `Seguimiento: ${b.status}`,
      );
      return { ok: true };
    });
  }
}
