import {
  loadContinuityEvents,
  nonTrainingDates,
  studentStateOn,
} from '../school-records/continuity.rules';
import { attendanceAlert } from './attendance-alerts';
import { nowInChile } from '../schedule/schedule.util';
import { Injectable } from '@nestjs/common';
import { DojoRole, TrialStatus } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { emptyToNull } from '../events/events.util';
import { PrismaService } from '../prisma/prisma.service';
import { ScheduleService } from '../schedule/schedule.service';
import {
  calendarChanges,
  nextCalendarClass,
} from '../school-operations/class-calendar';
import {
  attendanceDay,
  classifyFollowUp,
  followUpWindowStart,
} from './follow-ups.rules';
import { CreateFollowUpDto } from './dto/follow-up.dto';

@Injectable()
export class FollowUpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly schedule: ScheduleService,
  ) {}

  async list(dojoId: string, requesterId: string, now = new Date()) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const today = nowInChile(now).date;

    const [
      dojo,
      memberships,
      lastPresent,
      firstSeen,
      profiles,
      contacts,
      slots,
      trials,
    ] = await Promise.all([
      this.prisma.dojo.findUnique({
        where: { id: dojoId },
        select: { name: true },
      }),
      this.prisma.dojoMembership.findMany({
        where: { dojoId, role: DojoRole.STUDENT },
        select: {
          userId: true,
          createdAt: true,
          user: {
            select: {
              name: true,
              phone: true,
              emergencyName: true,
              emergencyPhone: true,
            },
          },
        },
      }),
      this.prisma.attendance.groupBy({
        by: ['userId'],
        where: { dojoId, present: true, date: { lte: new Date(today) } },
        _max: { date: true },
      }),
      this.prisma.attendance.groupBy({
        by: ['userId'],
        where: { dojoId, date: { lte: new Date(today) } },
        _min: { date: true },
      }),
      this.prisma.studentProfile.findMany({
        where: { dojoId },
        select: { userId: true, emergencyName: true, emergencyPhone: true },
      }),
      this.prisma.studentFollowUp.findMany({
        where: { dojoId },
        orderBy: { contactedAt: 'desc' },
        distinct: ['userId'],
        select: {
          userId: true,
          contactedAt: true,
          note: true,
          contactedBy: { select: { name: true } },
        },
      }),
      this.schedule.activeSlots(dojoId),
      this.prisma.trialRequest.findMany({
        where: {
          dojoId,
          status: { in: [TrialStatus.NEW, TrialStatus.CONTACTED] },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          forChild: true,
          age: true,
          slotLabel: true,
          message: true,
          status: true,
          createdAt: true,
        },
      }),
    ]);

    const from = [
      attendanceDay(new Date(Date.parse(today) - 14 * 86_400_000)),
      ...memberships.map((m) => nowInChile(m.createdAt).date),
      ...firstSeen.flatMap((r) =>
        r._min.date ? [attendanceDay(r._min.date)] : [],
      ),
      ...lastPresent.flatMap((r) =>
        r._max.date ? [attendanceDay(r._max.date)] : [],
      ),
    ].sort()[0];
    const changes = await calendarChanges(
      this.prisma,
      [dojoId],
      from,
      attendanceDay(new Date(Date.parse(today) + 366 * 86_400_000)),
    );
    const closedDates = new Set(
      changes
        .filter((c) => c.status === 'CANCELLED' && !c.slotId)
        .map((c) => attendanceDay(c.date)),
    );
    const continuity = await loadContinuityEvents(
      this.prisma,
      dojoId,
      memberships.map((member) => member.userId),
    );
    const closedByStudent = new Map(
      memberships.map((member) => [
        member.userId,
        new Set([
          ...closedDates,
          ...nonTrainingDates(continuity.get(member.userId) ?? [], from, today),
        ]),
      ]),
    );
    const globalWindow = followUpWindowStart(today, closedDates);
    const windows = memberships.map((member) => ({
      userId: member.userId,
      date: {
        gte: new Date(
          followUpWindowStart(today, closedByStudent.get(member.userId)!),
        ),
      },
    }));
    const customWindows = windows.some(
      (window) => window.date.gte.toISOString().slice(0, 10) !== globalWindow,
    );
    const recent = await this.prisma.attendance.groupBy({
      by: ['userId'],
      where: {
        dojoId,
        present: true,
        ...(customWindows ? { OR: windows } : {}),
        date: {
          gte: new Date(
            customWindows
              ? windows
                  .map((window) => window.date.gte.toISOString().slice(0, 10))
                  .sort()[0]
              : globalWindow,
          ),
          lt: new Date(today),
        },
      },
      _count: { _all: true },
    });

    const lastPresentBy = new Map(
      lastPresent.map((r) => [r.userId, r._max.date]),
    );
    const recentBy = new Map(recent.map((r) => [r.userId, r._count._all]));
    const firstSeenBy = new Map(firstSeen.map((r) => [r.userId, r._min.date]));
    const profileBy = new Map(profiles.map((p) => [p.userId, p]));
    const contactBy = new Map(contacts.map((c) => [c.userId, c]));
    let trackingSince: Date | null = null;
    for (const row of firstSeen) {
      const d = row._min.date;
      if (d && (!trackingSince || d < trackingSince)) trackingSince = d;
    }

    const items = memberships.flatMap((m) => {
      if (studentStateOn(continuity.get(m.userId) ?? [], today) !== 'ACTIVE')
        return [];
      const first = firstSeenBy.get(m.userId);
      const joinedAt = first && first < m.createdAt ? first : m.createdAt;
      const joinedDate = [
        nowInChile(m.createdAt).date,
        ...(first ? [attendanceDay(first)] : []),
      ].sort()[0];
      const lastPresentAt = lastPresentBy.get(m.userId) ?? null;
      const contact = contactBy.get(m.userId);
      const rule = classifyFollowUp(
        {
          joinedAt,
          joinedDate,
          lastPresentAt,
          presentLast14: recentBy.get(m.userId) ?? 0,
          lastContactAt: contact?.contactedAt ?? null,
          trackingSince,
          closedDates: closedByStudent.get(m.userId) ?? closedDates,
        },
        now,
      );
      if (!rule.kind) return [];
      const profile = profileBy.get(m.userId);
      const ownPhone = m.user.phone?.trim() || null;
      const emergencyPhone =
        profile?.emergencyPhone ?? m.user.emergencyPhone ?? null;
      return [
        {
          userId: m.userId,
          name: m.user.name,
          kind: rule.kind,
          atRisk: rule.atRisk,
          phone: ownPhone ?? emergencyPhone,
          phoneIsEmergency: !ownPhone && Boolean(emergencyPhone),
          emergencyName: profile?.emergencyName ?? m.user.emergencyName ?? null,
          joinedAt: joinedAt.toISOString(),
          daysSinceJoined: rule.daysSinceJoined,
          lastPresentAt: lastPresentAt ? lastPresentAt.toISOString() : null,
          daysSincePresent: rule.daysSincePresent,
          effectiveDaysSincePresent: rule.effectiveDaysSincePresent,
          presentLast14: recentBy.get(m.userId) ?? 0,
          recentlyContacted: rule.recentlyContacted,
          lastContact: contact
            ? {
                at: contact.contactedAt.toISOString(),
                by: contact.contactedBy.name,
                note: contact.note,
              }
            : null,
        },
      ];
    });

    const byName = (a: { name: string }, b: { name: string }) =>
      a.name.localeCompare(b.name, 'es');
    const pending = (x: { recentlyContacted: boolean }) =>
      x.recentlyContacted ? 1 : 0;

    const beginners = items
      .filter((x) => x.kind === 'beginner')
      .sort(
        (a, b) =>
          pending(a) - pending(b) ||
          Number(b.atRisk) - Number(a.atRisk) ||
          a.daysSinceJoined - b.daysSinceJoined ||
          byName(a, b),
      );
    // Recent drop-outs first: they are the easiest to bring back.
    const inactive = items
      .filter((x) => x.kind === 'inactive')
      .sort(
        (a, b) =>
          pending(a) - pending(b) ||
          (a.daysSincePresent ?? 9999) - (b.daysSincePresent ?? 9999) ||
          byName(a, b),
      );

    const next = nextCalendarClass(slots, changes, now);
    return {
      dojoName: dojo?.name ?? '',
      hasAttendance: trackingSince !== null,
      nextClass: next
        ? {
            name: next.slot.name,
            weekday: next.slot.weekday,
            startTime: next.slot.startTime,
            date: next.date,
          }
        : null,
      beginners,
      inactive,
      trials: trials.map((t) => ({
        id: t.id,
        name: t.name,
        email: t.email,
        phone: t.phone,
        forChild: t.forChild,
        age: t.age,
        slotLabel: t.slotLabel,
        message: t.message,
        status: t.status,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  }

  async attendanceAlerts(dojoId: string, actorId: string, now = new Date()) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    const today = nowInChile(now).date;
    const from = new Date(new Date(today).getTime() - 28 * 86400000);
    const [members, records, justified] = await Promise.all([
      this.prisma.dojoMembership.findMany({
        where: { dojoId, role: DojoRole.STUDENT },
        select: { userId: true, user: { select: { name: true } } },
      }),
      this.prisma.attendance.findMany({
        where: { dojoId, date: { gte: from, lt: new Date(today) } },
        select: { userId: true, date: true, slotId: true, present: true },
      }),
      this.prisma.absenceNotice.findMany({
        where: {
          dojoId,
          status: 'JUSTIFIED',
          date: { gte: from, lt: new Date(today) },
        },
        select: { studentId: true, date: true, slotId: true },
      }),
    ]);
    const continuity = await loadContinuityEvents(
      this.prisma,
      dojoId,
      members.map((member) => member.userId),
    );
    const items = members
      .flatMap((m) => {
        if (studentStateOn(continuity.get(m.userId) ?? [], today) !== 'ACTIVE')
          return [];
        const stats = attendanceAlert(
          records
            .filter(
              (r) =>
                r.userId === m.userId &&
                (r.present ||
                  studentStateOn(
                    continuity.get(m.userId) ?? [],
                    attendanceDay(r.date),
                  ) === 'ACTIVE'),
            )
            .map((r) => ({
              ...r,
              justified: justified.some(
                (a) =>
                  a.studentId === m.userId &&
                  a.date.getTime() === r.date.getTime() &&
                  (!a.slotId || a.slotId === r.slotId),
              ),
            })),
        );
        return stats.consecutiveAlert || stats.lowAttendance
          ? [{ userId: m.userId, name: m.user.name, ...stats }]
          : [];
      })
      .sort(
        (a, b) =>
          Number(b.consecutiveAlert) - Number(a.consecutiveAlert) ||
          (a.percentage ?? 100) - (b.percentage ?? 100) ||
          a.name.localeCompare(b.name, 'es'),
      );
    return { from: from.toISOString().slice(0, 10), until: today, items };
  }

  async record(dojoId: string, requesterId: string, dto: CreateFollowUpDto) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.authz.assertStudentInDojo(dto.userId, dojoId);
    const row = await this.prisma.studentFollowUp.create({
      data: {
        dojoId,
        userId: dto.userId,
        contactedById: requesterId,
        note: emptyToNull(dto.note),
      },
      select: {
        id: true,
        contactedAt: true,
        note: true,
        contactedBy: { select: { name: true } },
      },
    });
    return {
      id: row.id,
      at: row.contactedAt.toISOString(),
      by: row.contactedBy.name,
      note: row.note,
    };
  }
}
