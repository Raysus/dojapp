import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { ManagementService } from './management.service';
import { CopyBudgetDto } from './continuity.dto';
import { schoolLock, staffAccess, continuityAudit } from './continuity-access';
import { monthRange } from '../finance/finance.util';
import { nowInChile } from '../schedule/schedule.util';
import { attendanceAlert } from '../follow-ups/attendance-alerts';
function month(value: string) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(value))
    throw new BadRequestException('Elige un mes válido');
  return value;
}
@Injectable()
export class PlanningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly management: ManagementService,
  ) {}
  async copy(dojoId: string, actorId: string, b: CopyBudgetDto) {
    if (b.sourceMonth === b.targetMonth)
      throw new BadRequestException('Elige meses distintos');
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actorId, true);
      const source = await tx.budgetLine.findMany({
        where: { dojoId, month: b.sourceMonth },
      });
      if (!source.length)
        throw new ConflictException('El mes de origen no tiene presupuesto');
      const target = await tx.budgetLine.findMany({
        where: { dojoId, month: b.targetMonth },
      });
      const missing = source.filter(
        (s) =>
          !target.some((t) => t.kind === s.kind && t.category === s.category),
      );
      if (missing.length)
        await tx.budgetLine.createMany({
          data: missing.map((s) => ({
            dojoId,
            month: b.targetMonth,
            kind: s.kind,
            category: s.category,
            plannedCents: s.plannedCents,
            note: s.note,
          })),
        });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'Dojo',
        dojoId,
        'BUDGET_COPIED',
        `Presupuesto ${b.sourceMonth} → ${b.targetMonth}: ${missing.length} categorías añadidas`,
      );
      return {
        copied: missing.length,
        preserved: source.length - missing.length,
      };
    });
  }
  async forecast(dojoId: string, actorId: string, period: string) {
    const first = month(period),
      rows = [] as Array<{
        month: string;
        income: number;
        expense: number;
        balance: number;
        configured: number;
        pending: number;
      }>;
    for (let i = 0; i < 6; i++) {
      const date = new Date(`${first}-01T00:00:00Z`);
      date.setUTCMonth(date.getUTCMonth() + i);
      const key = date.toISOString().slice(0, 7);
      if (!key.startsWith('20')) break;
      const data = await this.management.budgets(dojoId, actorId, key);
      const total = (kind: string) =>
        data.items
          .filter((x) => x.kind === kind)
          .reduce(
            (n, x) => n + Math.max(x.planned ?? 0, x.actual + x.pending),
            0,
          );
      const income = total('INCOME'),
        expense = total('EXPENSE');
      rows.push({
        month: key,
        income,
        expense,
        balance: income - expense,
        configured: data.items.filter((x) => x.planned !== null).length,
        pending: data.items.reduce((n, x) => n + x.pending, 0),
      });
    }
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    return { rows };
  }
  async branches(actorId: string, period: string) {
    const key = month(period),
      { from, to } = monthRange(key),
      today = new Date(nowInChile().date),
      attendanceStart = new Date(`${key}-01T00:00:00.000Z`),
      nextMonth = new Date(attendanceStart);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    const attendanceEnd = new Date(
      Math.min(nextMonth.getTime(), today.getTime()),
    );
    const access = await this.prisma.dojoMembership.findMany({
      where: { userId: actorId, role: 'PROFESSOR' },
      select: { dojo: { select: { id: true, name: true } } },
      orderBy: { dojo: { name: 'asc' } },
    });
    const rows = [] as Array<Record<string, unknown>>,
      uniqueStudents = new Set<string>();
    let allPresent = 0,
      allRecorded = 0;
    for (const { dojo } of access) {
      await this.authz.assertProfessorInDojo(actorId, dojo.id);
      const [members, records, justified, entries] = await Promise.all([
        this.prisma.dojoMembership.findMany({
          where: { dojoId: dojo.id, role: 'STUDENT' },
          select: { userId: true },
        }),
        this.prisma.attendance.findMany({
          where: {
            dojoId: dojo.id,
            date: { gte: attendanceStart, lt: attendanceEnd },
          },
          select: { userId: true, date: true, slotId: true, present: true },
        }),
        this.prisma.absenceNotice.findMany({
          where: {
            dojoId: dojo.id,
            date: { gte: attendanceStart, lt: attendanceEnd },
            status: 'JUSTIFIED',
          },
          select: { studentId: true, date: true, slotId: true },
        }),
        this.prisma.ledgerEntry.findMany({
          where: {
            dojoId: dojo.id,
            occurredOn: { gte: from, lte: to },
            status: { not: 'CANCELLED' },
            currency: 'CLP',
          },
          select: { kind: true, status: true, amountCents: true },
        }),
      ]);
      let present = 0,
        recorded = 0;
      for (const m of members) {
        uniqueStudents.add(m.userId);
        const stats = attendanceAlert(
          records
            .filter((r) => r.userId === m.userId)
            .map((r) => ({
              ...r,
              justified: justified.some(
                (j) =>
                  j.studentId === m.userId &&
                  j.date.getTime() === r.date.getTime() &&
                  (!j.slotId || j.slotId === r.slotId),
              ),
            })),
        );
        present += stats.present;
        recorded += stats.recorded;
      }
      const sum = (kind: string, status: string) =>
        entries
          .filter((e) => e.kind === kind && e.status === status)
          .reduce((n, e) => n + e.amountCents, 0);
      const income = sum('INCOME', 'PAID'),
        expense = sum('EXPENSE', 'PAID');
      allPresent += present;
      allRecorded += recorded;
      rows.push({
        id: dojo.id,
        name: dojo.name,
        students: members.length,
        present,
        recorded,
        attendance: recorded ? Math.round((present * 100) / recorded) : null,
        income,
        expense,
        balance: income - expense,
        pendingIncome: sum('INCOME', 'PENDING'),
        pendingExpense: sum('EXPENSE', 'PENDING'),
      });
    }
    for (const { dojo } of access)
      await this.authz.assertProfessorInDojo(actorId, dojo.id);
    return {
      month: key,
      rows,
      uniqueStudents: uniqueStudents.size,
      present: allPresent,
      recorded: allRecorded,
      attendance: allRecorded
        ? Math.round((allPresent * 100) / allRecorded)
        : null,
    };
  }
}
