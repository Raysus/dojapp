import {
  loadContinuityEvents,
  studentStateOn,
} from '../school-records/continuity.rules';
import {
  calendarChanges,
  sessionOverride,
} from '../school-operations/class-calendar';
import { nowInChile } from '../schedule/schedule.util';
import { BudoService } from '../budo/budo.service';
import { DojoContentsService } from '../contents/dojo-contents.service';
import { FamilyAccessService } from '../authorization/family-access.service';
import {
  guardianManaged,
  isMinor,
  participationState,
} from '../authorization/student-access';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DojoRole, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  PasswordTokensService,
  STAFF_RESET_TTL_HOURS,
  unusablePasswordHash,
} from '../auth/password-tokens.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { ConsentsService } from '../consents/consents.service';
import { isDemoEmail } from '../demo/demo.catalog';
import { emptyToNull } from '../events/events.util';
import { EventsService } from '../events/events.service';
import { FeesService } from '../fees/fees.service';
import { PrismaService } from '../prisma/prisma.service';
import { ScheduleService } from '../schedule/schedule.service';
import { StudentsService } from '../students/students.service';
import { TournamentsService } from '../tournaments/tournaments.service';
import { AddGuardianDto, GuardianConsentsDto } from './dto/guardians.dto';

export type GuardianView = {
  id: string;
  name: string;
  email: string;
  relation: string | null;
  paymentResponsible: boolean;
  signedIn: boolean;
};

@Injectable()
export class GuardiansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly passwordTokens: PasswordTokensService,
    private readonly students: StudentsService,
    private readonly schedule: ScheduleService,
    private readonly events: EventsService,
    private readonly consents: ConsentsService,
    private readonly tournaments: TournamentsService,
    private readonly fees: FeesService,
    private readonly access: FamilyAccessService,
    private readonly budo: BudoService,
    private readonly contents: DojoContentsService,
  ) {}

  async listForStudent(dojoId: string, studentId: string, requesterId: string) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);
    return this.guardiansOf(dojoId, studentId);
  }

  async add(
    dojoId: string,
    studentId: string,
    requesterId: string,
    dto: AddGuardianDto,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const membership = await this.authz.assertStudentInDojo(studentId, dojoId);

    const email = dto.email.trim().toLowerCase();
    const name = dto.name.trim();
    if (!name)
      throw new BadRequestException('Escribe el nombre del apoderado/a');
    if (isDemoEmail(email))
      throw new BadRequestException('Ese correo es de la escuela de ejemplo');

    let user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        birthDate: true,
        accessMode: true,
      },
    });
    let invitation: 'sent' | 'failed' | null = null;

    if (!user) {
      const temporary = dto.password?.trim();
      if (!temporary && !this.passwordTokens.mailEnabled) {
        throw new BadRequestException(
          'El envío de correos no está activo: define una contraseña temporal (mín. 6 caracteres).',
        );
      }
      if (!temporary) await this.passwordTokens.assertSchoolCanInvite(dojoId);
      user = await this.prisma.user.create({
        data: {
          email,
          name,
          password: temporary
            ? await bcrypt.hash(temporary, 10)
            : await unusablePasswordHash(),
          role: UserRole.GUARDIAN,
          mustChangePassword: Boolean(temporary),
        },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          birthDate: true,
          accessMode: true,
        },
      });
      if (!temporary) {
        const sent = await this.passwordTokens.sendInvite(
          user,
          membership.dojo.name,
          membership.user.name,
        );
        invitation = sent ? 'sent' : 'failed';
      }
    } else {
      if (user.id === studentId) {
        throw new BadRequestException(
          'El apoderado/a no puede ser el mismo alumno',
        );
      }
      if (isMinor(user.birthDate) || user.accessMode === 'MANAGED')
        throw new BadRequestException(
          'El apoderado debe tener una cuenta propia de adulto',
        );
      if (user.role === UserRole.ADMIN) {
        throw new BadRequestException(
          'Ese correo es de una cuenta de administrador',
        );
      }
    }

    const existing = await this.prisma.guardianLink.findUnique({
      where: {
        guardianId_studentId_dojoId: { guardianId: user.id, studentId, dojoId },
      },
      select: { id: true },
    });
    if (existing)
      throw new ConflictException(
        'Esa persona ya es apoderado/a de este alumno',
      );

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId" = ${dojoId} AND "userId" = ${studentId} FOR UPDATE`;
      const firstGuardian =
        (await tx.guardianLink.count({ where: { studentId, dojoId } })) === 0;
      await tx.guardianLink.create({
        data: {
          guardianId: user.id,
          studentId,
          dojoId,
          relation: emptyToNull(dto.relation),
          paymentResponsible: firstGuardian,
          createdById: requesterId,
        },
      });
    });

    return { guardians: await this.guardiansOf(dojoId, studentId), invitation };
  }

  async remove(
    dojoId: string,
    studentId: string,
    linkId: string,
    requesterId: string,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const link = await this.prisma.guardianLink.findFirst({
      where: { id: linkId, dojoId, studentId },
    });
    if (link?.paymentResponsible)
      throw new BadRequestException(
        'Asigna primero otro responsable de pagos desde Acceso y responsable',
      );
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: studentId },
      select: { accessMode: true, birthDate: true },
    });
    if (
      guardianManaged(user) &&
      (await this.prisma.guardianLink.count({
        where: { studentId, dojoId },
      })) <= 1
    )
      throw new BadRequestException(
        'El alumno necesita mantener un apoderado vinculado',
      );
    const { count } = await this.prisma.guardianLink.deleteMany({
      where: { id: linkId, dojoId, studentId },
    });
    if (!count) throw new NotFoundException('Apoderado/a no encontrado');
    return this.guardiansOf(dojoId, studentId);
  }

  /** Invitation if they never signed in, password reset otherwise. */
  async sendLink(
    dojoId: string,
    studentId: string,
    linkId: string,
    requesterId: string,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    if (!this.passwordTokens.mailEnabled) {
      throw new ServiceUnavailableException(
        'El envío de correos no está activo todavía.',
      );
    }
    await this.passwordTokens.assertSchoolCanInvite(dojoId);
    const link = await this.prisma.guardianLink.findFirst({
      where: { id: linkId, dojoId, studentId },
      select: {
        guardian: { select: { id: true, email: true, name: true, role: true } },
        student: { select: { name: true } },
        dojo: { select: { name: true } },
      },
    });
    if (!link) throw new NotFoundException('Apoderado/a no encontrado');
    if (link.guardian.role !== UserRole.GUARDIAN) {
      throw new BadRequestException(
        'Esa persona ya tiene su cuenta en Dojirapp: entra con ella y verá «Mi familia»',
      );
    }

    const signedIn =
      (await this.prisma.refreshToken.count({
        where: { userId: link.guardian.id },
      })) > 0;
    const sent = signedIn
      ? await this.passwordTokens.sendReset(
          link.guardian,
          STAFF_RESET_TTL_HOURS * 60,
        )
      : await this.passwordTokens.sendInvite(
          link.guardian,
          link.dojo.name,
          link.student.name,
        );
    if (!sent) {
      throw new ServiceUnavailableException(
        'No se pudo enviar el correo. Intenta de nuevo en unos minutos.',
      );
    }
    return {
      ok: true,
      kind: signedIn ? 'reset' : 'invite',
      email: link.guardian.email,
    };
  }

  /** Children the guardian follows, limited to the dojos where each link is still valid. */
  async agenda(guardianId: string, now = new Date()) {
    const children = await this.children(guardianId); // Revalidates each live family/school link.
    const today = nowInChile(now);
    const until = new Date(new Date(today.date).getTime() + 30 * 86400000)
      .toISOString()
      .slice(0, 10);
    const dojoIds = [
      ...new Set(children.flatMap((c) => c.dojos.map((d) => d.dojoId))),
    ];
    const pairs = children.flatMap((c) =>
      c.dojos.map((d) => ({ studentId: c.studentId, dojoId: d.dojoId })),
    );
    const [slots, absences] = dojoIds.length
      ? await Promise.all([
          this.prisma.classSlot.findMany({
            where: { dojoId: { in: dojoIds }, archivedAt: null },
          }),
          this.prisma.absenceNotice.findMany({
            where: {
              OR: pairs,
              AND: [
                {
                  OR: [
                    {
                      date: { gte: new Date(today.date), lte: new Date(until) },
                      status: 'JUSTIFIED',
                    },
                    {
                      makeupDate: {
                        gte: new Date(today.date),
                        lte: new Date(until),
                      },
                      makeupStatus: 'CONFIRMED',
                    },
                  ],
                },
              ],
            },
            select: {
              studentId: true,
              dojoId: true,
              date: true,
              slotId: true,
              status: true,
              makeupDate: true,
              makeupSlotId: true,
              makeupStatus: true,
            },
          }),
        ])
      : [[], []];
    const changes = await calendarChanges(
      this.prisma,
      dojoIds,
      today.date,
      until,
    );
    const continuity = new Map(
      await Promise.all(
        dojoIds.map(
          async (dojoId) =>
            [
              dojoId,
              await loadContinuityEvents(
                this.prisma,
                dojoId,
                children
                  .filter((child) =>
                    child.dojos.some((dojo) => dojo.dojoId === dojoId),
                  )
                  .map((child) => child.studentId),
              ),
            ] as const,
        ),
      ),
    );
    const items: Array<{
      id: string;
      sharedKey?: string;
      endTime?: string | null;
      kind: string;
      studentId: string;
      childName: string;
      dojoId: string;
      dojoName: string;
      title: string;
      date: string | null;
      time: string | null;
      detail: string;
      view: string;
    }> = [];
    for (const child of children)
      for (const dojo of child.dojos) {
        const base = {
          studentId: child.studentId,
          childName: child.name,
          dojoId: dojo.dojoId,
          dojoName: dojo.dojoName,
        };
        const notices = absences.filter(
          (a) => a.studentId === child.studentId && a.dojoId === dojo.dojoId,
        );
        for (let offset = 0; offset < 14; offset++) {
          const day = new Date(
            new Date(today.date).getTime() + offset * 86400000,
          );
          const date = day.toISOString().slice(0, 10);
          if (
            studentStateOn(
              continuity.get(dojo.dojoId)?.get(child.studentId) ?? [],
              date,
            ) !== 'ACTIVE'
          )
            continue;
          const weekday = day.getUTCDay() || 7;
          for (const baseSlot of slots.filter(
            (s) => s.dojoId === dojo.dojoId && s.weekday === weekday,
          )) {
            const effective = sessionOverride(baseSlot, date, changes);
            const slot = effective ?? baseSlot;
            const makeup = notices.some(
              (a) =>
                a.makeupStatus === 'CONFIRMED' &&
                a.makeupSlotId === slot.id &&
                a.makeupDate?.toISOString().slice(0, 10) === date,
            );
            const assigned =
              !slot.rosterConfigured ||
              slot.studentIds.includes(child.studentId);
            if (!effective && (assigned || makeup)) {
              const note =
                changes.find(
                  (c) =>
                    c.dojoId === dojo.dojoId &&
                    c.date.toISOString().slice(0, 10) === date &&
                    (!c.slotId || c.slotId === slot.id) &&
                    c.status === 'CANCELLED',
                )?.note ?? '';
              items.push({
                ...base,
                id: `cancelled:${child.studentId}:${slot.id}:${date}`,
                sharedKey: `cancelled:${slot.id}:${date}`,
                kind: 'CLASS_CANCELLED',
                title: `Clase suspendida · ${slot.name}`,
                date,
                time: slot.startTime,
                detail: note,
                view: 'clases',
              });
              continue;
            }
            if (
              (!assigned && !makeup) ||
              (offset === 0 && slot.startTime <= today.time)
            )
              continue;
            if (
              notices.some(
                (a) =>
                  a.status === 'JUSTIFIED' &&
                  a.date.toISOString().slice(0, 10) === date &&
                  (!a.slotId || a.slotId === slot.id),
              )
            )
              continue;
            items.push({
              ...base,
              id: `class:${child.studentId}:${slot.id}:${date}`,
              kind: 'CLASS',
              sharedKey: `class:${slot.id}:${date}`,
              endTime: slot.endTime,
              title: slot.name,
              date,
              time: slot.startTime,
              detail: [
                makeup ? 'Recuperación confirmada' : 'Clase programada',
                effective?.calendarNote,
              ]
                .filter(Boolean)
                .join(' · '),
              view: 'clases',
            });
          }
        }
        for (const event of dojo.events) {
          const date = event.date.slice(0, 10);
          if (date >= today.date && date <= until)
            items.push({
              ...base,
              id: `event:${child.studentId}:${event.id}`,
              kind: 'EVENT',
              sharedKey: `event:${event.id}`,
              title: event.title,
              date,
              time: event.time,
              detail: event.place ?? '',
              view: 'clases',
            });
        }
        for (const due of dojo.fee?.dues ?? [])
          if (due.status === 'PENDING' && (!due.dueOn || due.dueOn <= until))
            items.push({
              ...base,
              id: `due:${due.id}`,
              kind: 'PAYMENT',
              title: due.label,
              date: due.dueOn,
              time: null,
              detail: `${due.amountCents.toLocaleString('es-CL')} CLP${due.overdue ? ' · Vencido' : ''}`,
              view: 'pagos',
            });
        if (dojo.stats?.examCall.called)
          items.push({
            ...base,
            id: `exam:${child.studentId}:${dojo.dojoId}`,
            kind: 'EXAM',
            title: `Examen${dojo.stats.examCall.targetGrade ? ' · ' + dojo.stats.examCall.targetGrade : ''}`,
            date: null,
            time: null,
            detail: 'Convocado. Confirma la fecha con el profesor.',
            view: 'progreso',
          });
        const calls = await this.tournaments.myCalls(
          child.studentId,
          dojo.dojoId,
        );
        for (const call of calls)
          if (
            call.date.slice(0, 10) >= today.date &&
            call.date.slice(0, 10) <= until &&
            !['CANCELLED', 'FINISHED'].includes(call.status)
          )
            items.push({
              ...base,
              id: `tournament:${child.studentId}:${call.id}`,
              kind: 'TOURNAMENT',
              title: call.tournament,
              date: call.date.slice(0, 10),
              time: call.scheduledTime,
              detail: [
                call.category,
                call.tatami ? `Tatami ${call.tatami}` : null,
              ]
                .filter(Boolean)
                .join(' · '),
              view: 'clases',
            });
      }
    for (const child of children)
      for (const dojo of child.dojos)
        await this.access.assertGuardian(
          guardianId,
          child.studentId,
          dojo.dojoId,
        );
    items.sort(
      (a, b) =>
        (a.date ?? '9999').localeCompare(b.date ?? '9999') ||
        (a.time ?? '23:59').localeCompare(b.time ?? '23:59') ||
        a.childName.localeCompare(b.childName, 'es'),
    );
    return {
      today: today.date,
      until,
      classDays: 14,
      children: children.map((c) => ({ id: c.studentId, name: c.name })),
      generatedAt: now.toISOString(),
      items,
    };
  }

  async children(guardianId: string) {
    const links = await this.activeLinks(guardianId);
    const byChild = new Map<
      string,
      {
        studentId: string;
        name: string;
        relation: string | null;
        dojoIds: Set<string>;
      }
    >();
    for (const link of links) {
      const row = byChild.get(link.studentId) ?? {
        studentId: link.studentId,
        name: link.student.name,
        relation: link.relation,
        dojoIds: new Set<string>(),
      };
      row.dojoIds.add(link.dojoId);
      byChild.set(link.studentId, row);
    }

    return Promise.all(
      [...byChild.values()].map(async (child) => {
        const [stats, schedule, events, consents, fees, contentBlocks] =
          await Promise.all([
            this.students.getMyStats(child.studentId),
            this.schedule.listMine(child.studentId),
            this.events.listMine(child.studentId),
            this.consents.listMine(child.studentId),
            this.fees.listMine(child.studentId),
            this.students.getAvailableContents(child.studentId),
          ]);
        const dojos = await Promise.all(
          [...child.dojoIds].map(async (dojoId) => {
            const link = await this.access.assertGuardian(
              guardianId,
              child.studentId,
              dojoId,
            );
            const [tournaments, budo, participation] = await Promise.all([
              this.tournaments.myResults(child.studentId, dojoId),
              this.budo.myBook(child.studentId, dojoId),
              participationState(this.prisma, dojoId, child.studentId),
            ]);
            const fee = fees.find((f) => f.dojoId === dojoId);
            const mandate = fee?.autoPay
              ? await this.prisma.feeMandate.findUnique({
                  where: { id: fee.autoPay.id },
                  select: { payerId: true },
                })
              : null;
            const dojo = await this.prisma.dojo.findUniqueOrThrow({
              where: { id: dojoId },
              select: { name: true, slug: true, enrollmentOpen: true },
            });
            return {
              dojoId,
              dojoName: dojo.name,
              participation,
              stats: stats.find((s) => s.dojoId === dojoId) ?? null,
              schedule: schedule.find((s) => s.dojoId === dojoId) ?? null,
              events: events.find((e) => e.dojoId === dojoId)?.events ?? [],
              consents: consents.find((c) => c.dojoId === dojoId) ?? null,
              fee: fee
                ? {
                    ...fee,
                    canPay: link.paymentResponsible,
                    canManageMandate: mandate
                      ? await this.access.canManageMandate(
                          guardianId,
                          child.studentId,
                          dojoId,
                          mandate.payerId,
                        )
                      : link.paymentResponsible,
                  }
                : null,
              contents: contentBlocks.find((c) => c.dojoId === dojoId) ?? null,
              tournaments,
              budo,
              enrollmentUrl:
                dojo.enrollmentOpen && dojo.slug
                  ? `/e/${dojo.slug}/inscripcion`
                  : null,
            };
          }),
        );
        return {
          studentId: child.studentId,
          name: child.name,
          relation: child.relation,
          medals: dojos.reduce(
            (sum, dojo) => ({
              gold: sum.gold + dojo.tournaments.medals.gold,
              silver: sum.silver + dojo.tournaments.medals.silver,
              bronze: sum.bronze + dojo.tournaments.medals.bronze,
            }),
            { gold: 0, silver: 0, bronze: 0 },
          ),
          dojos,
        };
      }),
    );
  }

  async signConsents(
    guardianId: string,
    studentId: string,
    dto: GuardianConsentsDto,
  ) {
    const link = await this.access.assertGuardian(
      guardianId,
      studentId,
      dto.dojoId,
    );
    return this.consents.saveAsGuardian(
      studentId,
      link.guardian,
      dto.dojoId,
      dto.decisions,
    );
  }

  async readContent(
    guardianId: string,
    studentId: string,
    dojoId: string,
    contentId: string,
  ) {
    await this.access.assertGuardian(guardianId, studentId, dojoId);
    return this.contents.getContentForDojo(
      dojoId,
      contentId,
      studentId,
      UserRole.STUDENT,
    );
  }
  async calls(guardianId: string, studentId: string, dojoId: string) {
    await this.access.assertGuardian(guardianId, studentId, dojoId);
    return this.tournaments.myCalls(studentId, dojoId);
  }

  private async activeLinks(guardianId: string) {
    const links = await this.prisma.guardianLink.findMany({
      where: { guardianId },
      orderBy: { createdAt: 'asc' },
      select: {
        studentId: true,
        dojoId: true,
        relation: true,
        student: { select: { name: true } },
        dojo: { select: { name: true } },
      },
    });
    if (!links.length) return [];
    const memberships = await this.prisma.dojoMembership.findMany({
      where: {
        role: DojoRole.STUDENT,
        OR: links.map((l) => ({ userId: l.studentId, dojoId: l.dojoId })),
      },
      select: { userId: true, dojoId: true },
    });
    const active = new Set(memberships.map((m) => `${m.userId}:${m.dojoId}`));
    return links.filter((l) => active.has(`${l.studentId}:${l.dojoId}`));
  }

  private async guardiansOf(
    dojoId: string,
    studentId: string,
  ): Promise<GuardianView[]> {
    const links = await this.prisma.guardianLink.findMany({
      where: { dojoId, studentId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        relation: true,
        paymentResponsible: true,
        guardian: { select: { id: true, name: true, email: true } },
      },
    });
    const ids = links.map((l) => l.guardian.id);
    const tokens = ids.length
      ? await this.prisma.refreshToken.findMany({
          where: { userId: { in: ids } },
          select: { userId: true },
          distinct: ['userId'],
        })
      : [];
    const signedIn = new Set(tokens.map((t) => t.userId));
    return links.map((l) => ({
      id: l.id,
      name: l.guardian.name,
      email: l.guardian.email,
      relation: l.relation,
      paymentResponsible: l.paymentResponsible,
      signedIn: signedIn.has(l.guardian.id),
    }));
  }
}
