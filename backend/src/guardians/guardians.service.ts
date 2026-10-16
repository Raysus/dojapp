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
  ForbiddenException,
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
    await this.authz.assertInstructorInDojo(requesterId, dojoId)
    await this.authz.assertStudentInDojo(studentId, dojoId)
    return this.guardiansOf(dojoId, studentId)
  }

  async add(dojoId: string, studentId: string, requesterId: string, dto: AddGuardianDto) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId)
    const membership = await this.authz.assertStudentInDojo(studentId, dojoId)

    const email = dto.email.trim().toLowerCase()
    const name = dto.name.trim()
    if (!name) throw new BadRequestException('Escribe el nombre del apoderado/a')
    if (isDemoEmail(email)) throw new BadRequestException('Ese correo es de la escuela de ejemplo')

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
      const temporary = dto.password?.trim()
      if (!temporary && !this.passwordTokens.mailEnabled) {
        throw new BadRequestException(
          'El envío de correos no está activo: define una contraseña temporal (mín. 6 caracteres).',
        )
      }
      if (!temporary) await this.passwordTokens.assertSchoolCanInvite(dojoId)
      user = await this.prisma.user.create({
        data: {
          email,
          name,
          password: temporary ? await bcrypt.hash(temporary, 10) : await unusablePasswordHash(),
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
        const sent = await this.passwordTokens.sendInvite(user, membership.dojo.name, membership.user.name)
        invitation = sent ? 'sent' : 'failed'
      }
    } else {
      if (user.id === studentId) {
        throw new BadRequestException('El apoderado/a no puede ser el mismo alumno')
      }
      if (isMinor(user.birthDate) || user.accessMode === 'MANAGED')
        throw new BadRequestException(
          'El apoderado debe tener una cuenta propia de adulto',
        );
      if (user.role === UserRole.ADMIN) {
        throw new BadRequestException('Ese correo es de una cuenta de administrador')
      }
    }

    const existing = await this.prisma.guardianLink.findUnique({
      where: { guardianId_studentId_dojoId: { guardianId: user.id, studentId, dojoId } },
      select: { id: true },
    })
    if (existing) throw new ConflictException('Esa persona ya es apoderado/a de este alumno')

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId" = ${dojoId} AND "userId" = ${studentId} FOR UPDATE`;
      const firstGuardian =
        (await tx.guardianLink.count({ where: { studentId, dojoId } })) === 0;
      await tx.guardianLink.create({
        data: {
          guardianId: user!.id,
          studentId,
          dojoId,
          relation: emptyToNull(dto.relation),
          paymentResponsible: firstGuardian,
          createdById: requesterId,
        },
      });
    });

    return { guardians: await this.guardiansOf(dojoId, studentId), invitation }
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
    })
    if (!count) throw new NotFoundException('Apoderado/a no encontrado')
    return this.guardiansOf(dojoId, studentId)
  }

  /** Invitation if they never signed in, password reset otherwise. */
  async sendLink(dojoId: string, studentId: string, linkId: string, requesterId: string) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId)
    if (!this.passwordTokens.mailEnabled) {
      throw new ServiceUnavailableException('El envío de correos no está activo todavía.')
    }
    await this.passwordTokens.assertSchoolCanInvite(dojoId)
    const link = await this.prisma.guardianLink.findFirst({
      where: { id: linkId, dojoId, studentId },
      select: {
        guardian: { select: { id: true, email: true, name: true, role: true } },
        student: { select: { name: true } },
        dojo: { select: { name: true } },
      },
    })
    if (!link) throw new NotFoundException('Apoderado/a no encontrado')
    if (link.guardian.role !== UserRole.GUARDIAN) {
      throw new BadRequestException(
        'Esa persona ya tiene su cuenta en Dojirapp: entra con ella y verá «Mi familia»',
      )
    }

    const signedIn = (await this.prisma.refreshToken.count({ where: { userId: link.guardian.id } })) > 0
    const sent = signedIn
      ? await this.passwordTokens.sendReset(link.guardian, STAFF_RESET_TTL_HOURS * 60)
      : await this.passwordTokens.sendInvite(link.guardian, link.dojo.name, link.student.name)
    if (!sent) {
      throw new ServiceUnavailableException('No se pudo enviar el correo. Intenta de nuevo en unos minutos.')
    }
    return { ok: true, kind: signedIn ? 'reset' : 'invite', email: link.guardian.email }
  }

  /** Children the guardian follows, limited to the dojos where each link is still valid. */
  async children(guardianId: string) {
    const links = await this.activeLinks(guardianId)
    const byChild = new Map<string, { studentId: string; name: string; relation: string | null; dojoIds: Set<string> }>()
    for (const link of links) {
      const row = byChild.get(link.studentId) ?? {
        studentId: link.studentId,
        name: link.student.name,
        relation: link.relation,
        dojoIds: new Set<string>(),
      }
      row.dojoIds.add(link.dojoId)
      byChild.set(link.studentId, row)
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
                    canManageMandate: mandate ? await this.access.canManageMandate(guardianId, child.studentId, dojoId, mandate.payerId) : link.paymentResponsible,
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
    )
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
    })
    if (!links.length) return []
    const memberships = await this.prisma.dojoMembership.findMany({
      where: {
        role: DojoRole.STUDENT,
        OR: links.map(l => ({ userId: l.studentId, dojoId: l.dojoId })),
      },
      select: { userId: true, dojoId: true },
    })
    const active = new Set(memberships.map(m => `${m.userId}:${m.dojoId}`))
    return links.filter(l => active.has(`${l.studentId}:${l.dojoId}`))
  }

  private async guardiansOf(dojoId: string, studentId: string): Promise<GuardianView[]> {
    const links = await this.prisma.guardianLink.findMany({
      where: { dojoId, studentId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        relation: true,
        paymentResponsible: true,
        guardian: { select: { id: true, name: true, email: true } },
      },
    })
    const ids = links.map(l => l.guardian.id)
    const tokens = ids.length
      ? await this.prisma.refreshToken.findMany({
          where: { userId: { in: ids } },
          select: { userId: true },
          distinct: ['userId'],
        })
      : []
    const signedIn = new Set(tokens.map(t => t.userId))
    return links.map(l => ({
      id: l.id,
      name: l.guardian.name,
      email: l.guardian.email,
      relation: l.relation,
      paymentResponsible: l.paymentResponsible,
      signedIn: signedIn.has(l.guardian.id),
    }))
  }
}
