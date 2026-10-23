import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { nowInChile } from '../schedule/schedule.util';
import { attendanceAlert } from '../follow-ups/attendance-alerts';

@Injectable()
export class MonthlyOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}
  async read(dojoId: string, actorId: string, period?: string) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const today = nowInChile().date;
    const month = period ?? today.slice(0, 7);
    if (typeof month !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))
      throw new BadRequestException('Mes inválido');
    const from = new Date(month + '-01T00:00:00Z');
    const until = new Date(from);
    until.setUTCMonth(until.getUTCMonth() + 1);
    const completeUntil = new Date(
      Math.min(until.getTime(), new Date(today).getTime()),
    );
    const members = await this.prisma.dojoMembership.findMany({
      where: { dojoId, role: 'STUDENT' },
      select: { userId: true, user: { select: { name: true } } },
    });
    const ids = members.map((m) => m.userId);
    const [attendance, absences, pending, received, pendingExams] =
      await Promise.all([
        this.prisma.attendance.findMany({
          where: {
            dojoId,
            userId: { in: ids },
            date: { gte: from, lt: completeUntil },
          },
          select: { userId: true, date: true, slotId: true, present: true },
        }),
        this.prisma.absenceNotice.findMany({
          where: {
            dojoId,
            studentId: { in: ids },
            status: 'JUSTIFIED',
            date: { gte: from, lt: completeUntil },
          },
          select: { studentId: true, date: true, slotId: true },
        }),
        this.prisma.ledgerEntry.findMany({
          where: {
            dojoId,
            kind: 'INCOME',
            period: month,
            status: 'PENDING',
            currency: 'CLP',
          },
          select: { amountCents: true, dueOn: true },
        }),
        this.prisma.ledgerEntry.findMany({
          where: {
            dojoId,
            kind: 'INCOME',
            studentId: { not: null },
            status: 'PAID',
            paidOn: { gte: from, lt: until },
            currency: 'CLP',
          },
          select: { amountCents: true },
        }),
        this.prisma.examCall.findMany({
          where: { dojoId, userId: { in: ids }, status: 'PENDING' },
          select: {
            userId: true,
            user: { select: { name: true } },
            targetGrade: { select: { name: true } },
          },
          orderBy: { calledAt: 'asc' },
        }),
      ]);
    const stats = members.map((member) => {
      const samples = attendance
        .filter((a) => a.userId === member.userId)
        .map((a) => ({
          ...a,
          justified: absences.some(
            (n) =>
              n.studentId === a.userId &&
              n.date.getTime() === a.date.getTime() &&
              (!n.slotId || n.slotId === a.slotId),
          ),
        }));
      return {
        id: member.userId,
        name: member.user.name,
        ...attendanceAlert(samples),
      };
    });
    const recorded = stats.reduce((s, a) => s + a.recorded, 0);
    const present = stats.reduce((s, a) => s + a.present, 0);
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    return {
      month,
      today,
      generatedAt: new Date().toISOString(),
      students: members.length,
      attendance: {
        recorded,
        present,
        percentage: recorded ? Math.round((present / recorded) * 100) : null,
        withoutRecords: stats.filter((a) => a.recorded === 0).length,
        followUp: stats
          .filter((a) => a.lowAttendance)
          .map((a) => ({
            id: a.id,
            name: a.name,
            percentage: a.percentage,
            recorded: a.recorded,
          })),
      },
      payments: {
        pending: pending.reduce((s, p) => s + p.amountCents, 0),
        pendingCount: pending.length,
        overdue: pending.filter(
          (p) => p.dueOn && p.dueOn.toISOString().slice(0, 10) < today,
        ).length,
        received: received.reduce((s, p) => s + p.amountCents, 0),
      },
      pendingExams: pendingExams.map((e) => ({
        studentId: e.userId,
        name: e.user.name,
        grade: e.targetGrade?.name ?? null,
      })),
    };
  }
}
