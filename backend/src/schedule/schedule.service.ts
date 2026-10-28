import { syncResourceCalendar } from '../workflow/resource-calendar';
import {
  loadContinuityEvents,
  studentStateOn,
} from '../school-records/continuity.rules';
import {
  calendarChanges,
  nextCalendarClass,
} from '../school-operations/class-calendar';
import { promoteSlotMakeups } from '../attendance/makeup-capacity';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DojoRole, UserRole } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { emptyToNull } from '../events/events.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreateClassSlotDto, UpdateClassSlotDto } from './dto/schedule.dto';
import { allocateRoster, nowInChile } from './schedule.util';

export type PublicClassSlot = {
  id: string;
  dojoId: string;
  weekday: number;
  startTime: string;
  endTime: string | null;
  name: string;
  studentIds: string[];
  rosterConfigured: boolean;
  capacity?: number | null;
  waitlistStudentIds?: string[];
};

type SlotRow = PublicClassSlot & { archivedAt: Date | null; createdAt: Date };

function toPublic(row: SlotRow, includeRoster = true): PublicClassSlot {
  return {
    id: row.id,
    dojoId: row.dojoId,
    weekday: row.weekday,
    startTime: row.startTime,
    endTime: row.endTime,
    name: row.name,
    studentIds: includeRoster ? row.studentIds : [],
    rosterConfigured: row.rosterConfigured,
    capacity: row.capacity ?? null,
    waitlistStudentIds: includeRoster ? (row.waitlistStudentIds ?? []) : [],
  };
}

const ORDER = [{ weekday: 'asc' as const }, { startTime: 'asc' as const }];

@Injectable()
export class ScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async listForDojo(dojoId: string, userId: string) {
    await this.assertMember(userId, dojoId);
    const [rows, membership] = await Promise.all([
      this.activeSlots(dojoId),
      this.prisma.dojoMembership.findFirst({
        where: { dojoId, userId },
        select: { role: true },
      }),
    ]);
    const mayReadRoster =
      membership?.role === DojoRole.PROFESSOR ||
      membership?.role === DojoRole.INSTRUCTOR;
    return rows.map((row) => toPublic(row, mayReadRoster));
  }

  /** Active weekly slots of a dojo, without permission checks (for internal use). */
  activeSlots(dojoId: string) {
    return this.prisma.classSlot.findMany({
      where: { dojoId, archivedAt: null },
      orderBy: ORDER,
    });
  }

  async listMine(userId: string) {
    const memberships = await this.prisma.dojoMembership.findMany({
      where: { userId, role: DojoRole.STUDENT },
      select: { dojo: { select: { id: true, name: true } } },
    });
    if (!memberships.length) return [];

    const rows = await this.prisma.classSlot.findMany({
      where: {
        dojoId: { in: memberships.map((m) => m.dojo.id) },
        archivedAt: null,
      },
      orderBy: ORDER,
    });

    const today = nowInChile().date;
    const changes = await calendarChanges(
      this.prisma,
      memberships.map((m) => m.dojo.id),
      today,
      new Date(new Date(today).getTime() + 366 * 86400000)
        .toISOString()
        .slice(0, 10),
    );
    const bookings = await this.prisma.absenceNotice.findMany({
      where: {
        dojoId: { in: memberships.map((m) => m.dojo.id) },
        studentId: userId,
        status: 'JUSTIFIED',
        makeupStatus: 'CONFIRMED',
        makeupDate: { gte: new Date(today) },
      },
      select: { dojoId: true, makeupSlotId: true, makeupDate: true },
    });
    const continuity = new Map(
      await Promise.all(
        memberships.map(
          async ({ dojo }) =>
            [
              dojo.id,
              (await loadContinuityEvents(this.prisma, dojo.id, [userId])).get(
                userId,
              ) ?? [],
            ] as const,
        ),
      ),
    );
    return memberships
      .map(({ dojo }) => {
        const slots = rows
          .filter(
            (r) =>
              r.dojoId === dojo.id &&
              (!r.rosterConfigured || r.studentIds.includes(userId)),
          )
          .map((row) => toPublic(row, false));
        const assigned = new Set(slots.map((s) => s.id));
        const next = nextCalendarClass(
          rows
            .filter((r) => r.dojoId === dojo.id)
            .map((row) => toPublic(row, false)),
          changes,
          new Date(),
          (slot, date) =>
            studentStateOn(continuity.get(dojo.id) ?? [], date) === 'ACTIVE' &&
            (assigned.has(slot.id) ||
              bookings.some(
                (b) =>
                  b.dojoId === dojo.id &&
                  b.makeupSlotId === slot.id &&
                  b.makeupDate?.toISOString().slice(0, 10) === date,
              )),
        );
        return {
          dojoId: dojo.id,
          dojoName: dojo.name,
          slots,
          next: next
            ? {
                slotId: next.slot.id,
                date: next.date,
                startTime: next.slot.startTime,
                name: next.slot.name,
                note:
                  [
                    !assigned.has(next.slot.id)
                      ? 'Recuperación confirmada'
                      : '',
                    next.slot.calendarNote,
                  ]
                    .filter(Boolean)
                    .join(' · ') || null,
              }
            : null,
        };
      })
      .filter((block) => block.slots.length > 0 || block.next !== null);
  }

  async create(dojoId: string, userId: string, dto: CreateClassSlotDto) {
    await this.assertStaff(userId, dojoId);
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('Ponle nombre a la clase');
    this.assertTimes(dto.startTime, dto.endTime);

    const row = await this.prisma.classSlot.create({
      data: {
        dojoId,
        weekday: dto.weekday,
        startTime: dto.startTime,
        endTime: emptyToNull(dto.endTime),
        name,
        capacity: dto.capacity ?? null,
        rosterConfigured: dto.capacity != null,
      },
    });
    return toPublic(row);
  }

  async update(
    dojoId: string,
    slotId: string,
    userId: string,
    dto: UpdateClassSlotDto,
  ) {
    await this.assertStaff(userId, dojoId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR SHARE`;
      await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "id" = ${slotId} AND "dojoId" = ${dojoId} FOR UPDATE`;
      const existing = await tx.classSlot.findFirst({
        where: { id: slotId, dojoId, archivedAt: null },
      });
      if (!existing) throw new NotFoundException('La clase no existe');

      const data: Partial<
        Pick<
          SlotRow,
          | 'weekday'
          | 'startTime'
          | 'endTime'
          | 'name'
          | 'studentIds'
          | 'rosterConfigured'
          | 'capacity'
          | 'waitlistStudentIds'
        >
      > = {};
      if (dto.capacity !== undefined) data.capacity = dto.capacity;
      if (dto.weekday != null) data.weekday = dto.weekday;
      if (dto.startTime != null) data.startTime = dto.startTime;
      if (dto.endTime !== undefined) data.endTime = emptyToNull(dto.endTime);
      if (dto.name != null) {
        const name = dto.name.trim();
        if (!name) throw new BadRequestException('Ponle nombre a la clase');
        data.name = name;
      }
      if (dto.studentIds !== undefined || dto.capacity !== undefined) {
        const previous = [
          ...existing.studentIds,
          ...(existing.waitlistStudentIds ?? []),
        ];
        const requested =
          dto.studentIds ??
          (existing.rosterConfigured
            ? previous
            : (
                await tx.dojoMembership.findMany({
                  where: { dojoId, role: DojoRole.STUDENT },
                  select: { userId: true },
                  orderBy: { user: { name: 'asc' } },
                })
              ).map((row) => row.userId));
        const studentIds = [...new Set(requested)];
        const count = await tx.dojoMembership.count({
          where: { dojoId, role: DojoRole.STUDENT, userId: { in: studentIds } },
        });
        if (count !== studentIds.length) {
          throw new BadRequestException(
            'La lista contiene personas que no son alumnos de esta escuela',
          );
        }
        const capacity =
          dto.capacity !== undefined
            ? dto.capacity
            : (existing.capacity ?? null);
        data.capacity = capacity;
        Object.assign(data, allocateRoster(previous, studentIds, capacity));
        if (data.capacity != null) {
          const extra = await tx.absenceNotice.groupBy({
            by: ['makeupDate'],
            where: {
              dojoId,
              makeupSlotId: slotId,
              makeupStatus: 'CONFIRMED',
              makeupDate: { gte: new Date(nowInChile().date) },
              studentId: { notIn: data.studentIds },
              student: {
                dojoMemberships: { some: { dojoId, role: DojoRole.STUDENT } },
              },
            },
            _count: { _all: true },
          });
          const trials = await tx.enrollmentRequest.groupBy({
            by: ['trialDate'],
            where: {
              dojoId,
              status: 'PENDING_REVIEW',
              verifiedAt: { not: null },
              trialReservedAt: { not: null },
              trialSlotId: slotId,
              trialDate: { gte: new Date(nowInChile().date) },
            },
            _count: { _all: true },
          });
          const dates = new Set([
            ...extra.map((g) => g.makeupDate!.toISOString()),
            ...trials.map((g) => g.trialDate!.toISOString()),
          ]);
          if (
            [...dates].some(
              (date) =>
                (extra.find((g) => g.makeupDate!.toISOString() === date)?._count
                  ._all ?? 0) +
                  (trials.find((g) => g.trialDate!.toISOString() === date)
                    ?._count._all ?? 0) +
                  (data.studentIds?.length ?? 0) >
                data.capacity!,
            )
          ) {
            throw new BadRequestException(
              'Hay recuperaciones o pruebas reservadas que excederían el cupo. Reubícalas antes de reducirlo.',
            );
          }
        }
      }
      if (
        dto.weekday != null &&
        dto.weekday !== existing.weekday &&
        (await tx.enrollmentRequest.count({
          where: {
            dojoId,
            status: 'PENDING_REVIEW',
            trialReservedAt: { not: null },
            trialSlotId: slotId,
            trialDate: { gte: new Date(nowInChile().date) },
          },
        }))
      )
        throw new BadRequestException(
          'Hay pruebas reservadas. Reubícalas antes de cambiar el día.',
        );
      if (
        dto.weekday != null &&
        dto.weekday !== existing.weekday &&
        (await tx.absenceNotice.count({
          where: {
            dojoId,
            makeupSlotId: slotId,
            makeupStatus: 'CONFIRMED',
            makeupDate: { gte: new Date(nowInChile().date) },
          },
        }))
      )
        throw new BadRequestException(
          'Hay recuperaciones confirmadas. Reubícalas antes de cambiar el día de la clase.',
        );
      this.assertTimes(
        data.startTime ?? existing.startTime,
        data.endTime !== undefined ? data.endTime : existing.endTime,
      );

      const row = await tx.classSlot.update({ where: { id: slotId }, data });
      await promoteSlotMakeups(tx, dojoId, slotId, userId);
      await syncResourceCalendar(tx, dojoId);
      return toPublic(row);
    });
  }

  /** Archive instead of delete: past attendance keeps pointing at the class. */
  async archive(dojoId: string, slotId: string, userId: string) {
    await this.assertStaff(userId, dojoId);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "id" = ${slotId} AND "dojoId" = ${dojoId} FOR UPDATE`;
      const existing = await tx.classSlot.findFirst({
        where: { id: slotId, dojoId, archivedAt: null },
        select: { id: true },
      });
      if (!existing) throw new NotFoundException('La clase no existe');
      if (
        await tx.absenceNotice.count({
          where: {
            dojoId,
            makeupSlotId: slotId,
            makeupStatus: 'CONFIRMED',
            makeupDate: { gte: new Date(nowInChile().date) },
          },
        })
      )
        throw new BadRequestException(
          'Hay recuperaciones confirmadas. Reubícalas antes de archivar la clase.',
        );
      if (
        await tx.enrollmentRequest.count({
          where: {
            dojoId,
            status: 'PENDING_REVIEW',
            trialReservedAt: { not: null },
            trialSlotId: slotId,
            trialDate: { gte: new Date(nowInChile().date) },
          },
        })
      )
        throw new BadRequestException(
          'Hay pruebas reservadas. Reubícalas antes de archivar la clase.',
        );
      await tx.classSlot.update({
        where: { id: slotId },
        data: { archivedAt: new Date() },
      });
      await syncResourceCalendar(tx, dojoId);
    });
    return { ok: true };
  }

  private assertTimes(start: string, end?: string | null) {
    if (end && end <= start) {
      throw new BadRequestException(
        'La hora de término debe ser posterior al inicio',
      );
    }
  }

  private async assertStaff(userId: string, dojoId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (user?.role === UserRole.ADMIN) return;
    await this.authz.assertDojoRole(userId, dojoId, [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);
  }

  private async assertMember(userId: string, dojoId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (user?.role === UserRole.ADMIN) return;
    await this.authz.assertUserInDojo(userId, dojoId);
  }
}
