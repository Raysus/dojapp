import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DojoRole, ExamCallStatus } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { BillingService } from '../billing/billing.service';
import { emptyToNull } from '../events/events.util';
import { parseDay } from '../finance/finance.util';
import { PrismaService } from '../prisma/prisma.service';
import { schoolLock } from '../school-management/continuity-access';
import { AddBudoRecordDto, TransferStudentDto } from './dto/budo.dto';

const day = (date: Date) => date.toISOString().slice(0, 10);

export type BudoRecordView = {
  id: string;
  kind: string;
  title: string;
  date: string;
  instructor: string | null;
  place: string | null;
  hours: number | null;
  notes: string | null;
  dojoName: string;
};

export type TransferView = {
  id: string;
  from: string;
  to: string;
  grade: string | null;
  note: string | null;
  by: string;
  at: string;
};

@Injectable()
export class BudoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly billing: BillingService,
  ) {}

  /** The booklet belongs to the student and travels with them between schools. */
  async studentBook(dojoId: string, studentId: string, requesterId: string) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);
    return this.book(studentId);
  }

  myBook(userId: string, dojoId?: string) {
    return this.book(userId, dojoId);
  }

  async listForDojo(dojoId: string, requesterId: string) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const rows = await this.prisma.budoRecord.findMany({
      where: { dojoId },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 500,
      include: { user: { select: { id: true, name: true } } },
    });
    const groups = new Map<
      string,
      Omit<BudoRecordView, 'id' | 'dojoName' | 'notes'> & {
        key: string;
        people: { recordId: string; userId: string; name: string }[];
      }
    >();
    for (const row of rows) {
      const key = [
        row.kind,
        row.title,
        day(row.date),
        row.instructor ?? '',
      ].join('|');
      let group = groups.get(key);
      if (!group) {
        group = {
          key,
          kind: row.kind,
          title: row.title,
          date: day(row.date),
          instructor: row.instructor,
          place: row.place,
          hours: row.hours,
          people: [],
        };
        groups.set(key, group);
      }
      group.people.push({
        recordId: row.id,
        userId: row.user.id,
        name: row.user.name,
      });
    }
    return [...groups.values()];
  }

  async add(dojoId: string, requesterId: string, dto: AddBudoRecordDto) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const userIds = [...new Set(dto.userIds)];
    const members = await this.prisma.dojoMembership.count({
      where: { dojoId, role: DojoRole.STUDENT, userId: { in: userIds } },
    });
    if (members !== userIds.length) {
      throw new BadRequestException(
        'Hay alumnos que no pertenecen a esta escuela',
      );
    }
    const base = {
      dojoId,
      kind: dto.kind,
      title: dto.title.trim(),
      date: parseDay(dto.date),
      instructor: emptyToNull(dto.instructor),
      place: emptyToNull(dto.place),
      hours: dto.hours ?? null,
      notes: emptyToNull(dto.notes),
      createdById: requesterId,
    };
    await this.prisma.budoRecord.createMany({
      data: userIds.map((userId) => ({ ...base, userId })),
    });
    return { added: userIds.length };
  }

  async remove(dojoId: string, recordId: string, requesterId: string) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const record = await this.prisma.budoRecord.findFirst({
      where: { id: recordId, dojoId },
    });
    if (!record) throw new NotFoundException('Registro no encontrado');
    if (record.eventId) {
      const eventId = record.eventId;
      await this.prisma.$transaction(async (tx) => {
        await schoolLock(tx, dojoId);
        const removed = await tx.budoRecord.deleteMany({
          where: { id: recordId, dojoId },
        });
        if (removed.count) {
          await tx.eventRegistration.updateMany({
            where: { eventId, studentId: record.userId },
            data: { attendedAt: null },
          });
        }
      });
    } else {
      await this.prisma.budoRecord.delete({ where: { id: recordId } });
    }
    return { ok: true };
  }

  async transferTargets(dojoId: string, requesterId: string) {
    await this.authz.assertProfessorInDojo(requesterId, dojoId);
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: {
        organizationId: true,
        styleId: true,
        organization: { select: { name: true } },
      },
    });
    if (!dojo?.organizationId) return { organization: null, dojos: [] };
    const dojos = await this.prisma.dojo.findMany({
      where: { organizationId: dojo.organizationId, id: { not: dojoId } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, styleId: true },
    });
    return {
      organization: dojo.organization?.name ?? null,
      dojos: dojos.map((d) => ({
        id: d.id,
        name: d.name,
        sameStyle: d.styleId === dojo.styleId,
      })),
    };
  }

  /**
   * Moves a student to another school of the same organization. Grade carries over when both
   * schools share the style; health and emergency data go along, the sensei's private notes stay.
   */
  async transfer(
    dojoId: string,
    studentId: string,
    requesterId: string,
    dto: TransferStudentDto,
  ) {
    await this.authz.assertProfessorInDojo(requesterId, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);
    if (dto.toDojoId === dojoId)
      throw new BadRequestException('Elige otra escuela');

    const [from, to] = await Promise.all([
      this.prisma.dojo.findUnique({
        where: { id: dojoId },
        select: { organizationId: true, styleId: true, name: true },
      }),
      this.prisma.dojo.findUnique({
        where: { id: dto.toDojoId },
        select: { organizationId: true, styleId: true, name: true },
      }),
    ]);
    if (!from || !to) throw new NotFoundException('Escuela no encontrada');
    if (!from.organizationId || from.organizationId !== to.organizationId) {
      throw new BadRequestException(
        'Solo puedes trasladar alumnos entre escuelas de la misma organización',
      );
    }
    const already = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId: dto.toDojoId } },
    });
    if (already) throw new BadRequestException(`Ya es parte de ${to.name}`);
    await this.billing.assertCanAddStudentSeat(dto.toDojoId);

    const [grade, profile] = await Promise.all([
      this.prisma.studentGrade.findUnique({
        where: { userId_dojoId: { userId: studentId, dojoId } },
        select: { gradeId: true },
      }),
      this.prisma.studentProfile.findUnique({
        where: { userId_dojoId: { userId: studentId, dojoId } },
        select: {
          emergencyName: true,
          emergencyPhone: true,
          medicalNotes: true,
        },
      }),
    ]);
    const carriedGradeId =
      grade && from.styleId === to.styleId ? grade.gradeId : null;

    await this.prisma.$transaction([
      this.prisma.dojoMembership.create({
        data: {
          userId: studentId,
          dojoId: dto.toDojoId,
          role: DojoRole.STUDENT,
        },
      }),
      ...(carriedGradeId
        ? [
            this.prisma.studentGrade.create({
              data: {
                userId: studentId,
                dojoId: dto.toDojoId,
                gradeId: carriedGradeId,
              },
            }),
          ]
        : []),
      ...(profile
        ? [
            this.prisma.studentProfile.upsert({
              where: {
                userId_dojoId: { userId: studentId, dojoId: dto.toDojoId },
              },
              update: profile,
              create: { userId: studentId, dojoId: dto.toDojoId, ...profile },
            }),
          ]
        : []),
      this.prisma.examCall.updateMany({
        where: { dojoId, userId: studentId, status: ExamCallStatus.PENDING },
        data: { status: ExamCallStatus.CANCELLED, resolvedAt: new Date() },
      }),
      this.prisma.studentTransfer.create({
        data: {
          userId: studentId,
          fromDojoId: dojoId,
          toDojoId: dto.toDojoId,
          gradeId: carriedGradeId,
          note: emptyToNull(dto.note),
          transferredById: requesterId,
        },
      }),
      this.prisma.studentGrade.deleteMany({
        where: { userId: studentId, dojoId },
      }),
      this.prisma.dojoMembership.delete({
        where: { userId_dojoId: { userId: studentId, dojoId } },
      }),
    ]);
    return {
      ok: true,
      toDojoName: to.name,
      gradeCarried: Boolean(carriedGradeId),
    };
  }

  private async book(
    userId: string,
    dojoId?: string,
  ): Promise<{ records: BudoRecordView[]; transfers: TransferView[] }> {
    const [records, transfers] = await Promise.all([
      this.prisma.budoRecord.findMany({
        where: { userId, ...(dojoId ? { dojoId } : {}) },
        orderBy: { date: 'desc' },
        include: { dojo: { select: { name: true } } },
      }),
      this.prisma.studentTransfer.findMany({
        where: {
          userId,
          ...(dojoId ? { fromDojoId: dojoId, toDojoId: dojoId } : {}),
        },
        orderBy: { createdAt: 'desc' },
        include: {
          fromDojo: { select: { name: true } },
          toDojo: { select: { name: true } },
          transferredBy: { select: { name: true } },
        },
      }),
    ]);
    const gradeIds = transfers
      .map((t) => t.gradeId)
      .filter((v): v is string => Boolean(v));
    const grades = gradeIds.length
      ? await this.prisma.grade.findMany({
          where: { id: { in: gradeIds } },
          select: { id: true, name: true },
        })
      : [];
    const gradeName = new Map(grades.map((g) => [g.id, g.name]));
    return {
      records: records.map((r) => ({
        id: r.id,
        kind: r.kind,
        title: r.title,
        date: day(r.date),
        instructor: r.instructor,
        place: r.place,
        hours: r.hours,
        notes: r.notes,
        dojoName: r.dojo.name,
      })),
      transfers: transfers.map((t) => ({
        id: t.id,
        from: t.fromDojo.name,
        to: t.toDojo.name,
        grade: t.gradeId ? (gradeName.get(t.gradeId) ?? null) : null,
        note: t.note,
        by: t.transferredBy.name,
        at: t.createdAt.toISOString(),
      })),
    };
  }
}
