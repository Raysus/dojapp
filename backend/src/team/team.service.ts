import { nowInChile } from '../schedule/schedule.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DojoRole, UserRole } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import {
  PasswordTokensService,
  unusablePasswordHash,
} from '../auth/password-tokens.service';
import { MailService } from '../mail/mail.service';
import { addedToTeamEmail, appPublicUrl } from '../mail/mail.templates';
import { PrismaService } from '../prisma/prisma.service';

const STAFF = [DojoRole.PROFESSOR, DojoRole.INSTRUCTOR];

@Injectable()
export class TeamService {
  private readonly logger = new Logger(TeamService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordTokens: PasswordTokensService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
  ) {}

  async list(dojoId: string) {
    const members = await this.prisma.dojoMembership.findMany({
      where: { dojoId, role: { in: STAFF } },
      orderBy: [{ role: 'desc' }, { createdAt: 'asc' }],
      select: {
        role: true,
        user: { select: { id: true, name: true, email: true } },
      },
    });
    const signedIn = await this.prisma.refreshToken.groupBy({
      by: ['userId'],
      where: { userId: { in: members.map((m) => m.user.id) } },
    });
    const active = new Set(signedIn.map((row) => row.userId));
    return members.map((m) => ({
      ...m.user,
      role: m.role,
      signedIn: active.has(m.user.id),
    }));
  }

  /** New people get an invitation; existing professor accounts are just added and told by email. */
  async addInstructor(
    dojoId: string,
    dto: { name: string; email: string },
    actorId: string,
  ) {
    const email = dto.email.trim().toLowerCase();
    const name = dto.name.trim();
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { name: true },
    });
    if (!dojo) throw new NotFoundException('Escuela no encontrada');
    await this.passwordTokens.assertSchoolCanInvite(dojoId);

    const found = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, name: true, role: true },
    });

    if (found) {
      if (found.role !== UserRole.PROFESSOR) {
        throw new ConflictException(
          'Ese correo es de una cuenta de alumno o apoderado. Usa otro correo para su cuenta de instructor, o escríbenos a contacto@dojirapp.cl.',
        );
      }
      const membership = await this.prisma.dojoMembership.findUnique({
        where: { userId_dojoId: { userId: found.id, dojoId } },
        select: { role: true },
      });
      if (membership)
        throw new ConflictException('Esa persona ya es parte de esta escuela.');
      await this.prisma.dojoMembership.create({
        data: { userId: found.id, dojoId, role: DojoRole.INSTRUCTOR },
      });
      this.audit.record({
        dojoId,
        actorId,
        action: 'team.add',
        entity: 'membership',
        entityId: found.id,
        summary: `Sumó a ${found.name} como instructor`,
      });
      void this.mail
        .send(
          addedToTeamEmail({
            to: found.email,
            name: found.name,
            schoolName: dojo.name,
            link: `${appPublicUrl()}/professor/dojos/${dojoId}`,
          }),
        )
        .catch((err) =>
          this.logger.warn(`Team email failed: ${(err as Error).message}`),
        );
      return { id: found.id, invitation: 'existing' as const };
    }

    if (!this.passwordTokens.mailEnabled) {
      throw new BadRequestException(
        'El envío de correos no está activo. Escríbenos para sumar al instructor.',
      );
    }
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          name,
          password: await unusablePasswordHash(),
          role: UserRole.PROFESSOR,
        },
        select: { id: true, email: true, name: true },
      });
      await tx.dojoMembership.create({
        data: { userId: created.id, dojoId, role: DojoRole.INSTRUCTOR },
      });
      return created;
    });
    const sent = await this.passwordTokens.sendInstructorInvite(
      user,
      dojo.name,
    );
    this.audit.record({
      dojoId,
      actorId,
      action: 'team.add',
      entity: 'membership',
      entityId: user.id,
      summary: `Invitó a ${user.name} como instructor`,
    });
    return {
      id: user.id,
      invitation: sent ? ('sent' as const) : ('failed' as const),
    };
  }

  async resendInvite(dojoId: string, userId: string) {
    const membership = await this.instructorMembership(dojoId, userId);
    await this.passwordTokens.assertSchoolCanInvite(dojoId);
    const signedIn =
      (await this.prisma.refreshToken.count({ where: { userId } })) > 0;
    if (signedIn)
      throw new ConflictException(
        'Ya entró a Dojirapp. Si olvidó su contraseña, puede pedir una nueva.',
      );
    const sent = await this.passwordTokens.sendInstructorInvite(
      membership.user,
      membership.dojo.name,
    );
    if (!sent)
      throw new ServiceUnavailableException(
        'No se pudo enviar el correo. Intenta de nuevo en unos minutos.',
      );
    return { ok: true, email: membership.user.email };
  }

  /** Only removes access to this school; the account and what they recorded stay. */
  async remove(dojoId: string, userId: string, actorId: string) {
    const membership = await this.instructorMembership(dojoId, userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      const current = await tx.dojoMembership.findUnique({
        where: { userId_dojoId: { userId, dojoId } },
      });
      if (current?.role !== 'INSTRUCTOR')
        throw new NotFoundException('No es instructor de esta escuela.');
      if (
        await tx.classResourcePlan.count({
          where: {
            dojoId,
            instructorId: userId,
            endDate: { gte: new Date(nowInChile().date) },
            OR: [
              { cancelledFrom: null },
              { cancelledFrom: { gt: new Date(nowInChile().date) } },
            ],
          },
        })
      )
        throw new ConflictException(
          'Reasigna las clases o reemplazos vigentes antes de retirar al instructor.',
        );
      await tx.dojoMembership.delete({
        where: { userId_dojoId: { userId, dojoId } },
      });
    });
    this.audit.record({
      dojoId,
      actorId,
      action: 'team.remove',
      entity: 'membership',
      entityId: userId,
      summary: `Quitó a ${membership.user.name} del equipo`,
    });
    return { ok: true };
  }

  private async instructorMembership(dojoId: string, userId: string) {
    const membership = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId, dojoId } },
      select: {
        role: true,
        user: { select: { id: true, email: true, name: true } },
        dojo: { select: { name: true } },
      },
    });
    if (!membership || membership.role !== DojoRole.INSTRUCTOR) {
      throw new NotFoundException('No es instructor de esta escuela.');
    }
    return membership;
  }
}
