import { isManagedEmail } from '../authorization/student-access';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import {
  appPublicUrl,
  inviteEmail,
  resetEmail,
  verifyEmailMessage,
} from '../mail/mail.templates';
import { isDemoEmail } from '../demo/demo.catalog';

export type PasswordTokenPurpose = 'INVITE' | 'RESET';
type TokenPurpose = PasswordTokenPurpose | 'VERIFY';

export const INVITE_TTL_DAYS = 7;
export const RESET_TTL_MINUTES = 60;
export const STAFF_RESET_TTL_HOURS = 24;
export const VERIFY_TTL_DAYS = 7;

const INVALID_LINK = 'El enlace no es válido o ya venció. Pide uno nuevo.';
export const UNVERIFIED_SCHOOL =
  'Confirma tu correo para enviar invitaciones. Te mandamos el enlace al crear la escuela; puedes pedirlo de nuevo desde el aviso en tu panel.';

export function hashPasswordToken(raw: string) {
  return createHash('sha256').update(raw).digest('hex');
}

/** Random password nobody knows: the account stays unusable until the invite is accepted. */
export async function unusablePasswordHash() {
  return bcrypt.hash(randomBytes(32).toString('base64url'), 10);
}

@Injectable()
export class PasswordTokensService {
  constructor(
    private prisma: PrismaService,
    private mail: MailService,
  ) {}

  get mailEnabled() {
    return this.mail.enabled;
  }

  async issue(userId: string, purpose: TokenPurpose, ttlMs: number) {
    const profile = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { accessMode: true },
    });
    if (profile?.accessMode === 'MANAGED' && purpose !== 'VERIFY')
      throw new BadRequestException(
        'El acceso de este perfil lo gestiona su apoderado',
      );
    const now = new Date();
    await this.prisma.passwordToken.updateMany({
      where: {
        userId,
        usedAt: null,
        purpose: purpose === 'VERIFY' ? 'VERIFY' : { not: 'VERIFY' },
      },
      data: { usedAt: now },
    });
    const raw = randomBytes(32).toString('base64url');
    await this.prisma.passwordToken.create({
      data: {
        userId,
        purpose,
        tokenHash: hashPasswordToken(raw),
        expiresAt: new Date(now.getTime() + ttlMs),
      },
    });
    return raw;
  }

  private linkFor(raw: string) {
    return `${appPublicUrl()}/restablecer?token=${encodeURIComponent(raw)}`;
  }

  async sendInvite(
    user: { id: string; email: string; name: string },
    schoolName: string,
    childName?: string,
  ) {
    const raw = await this.issue(
      user.id,
      'INVITE',
      INVITE_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
    return this.mail.send(
      inviteEmail({
        to: user.email,
        name: user.name,
        schoolName,
        link: this.linkFor(raw),
        days: INVITE_TTL_DAYS,
        childName,
      }),
    );
  }

  async sendInstructorInvite(
    user: { id: string; email: string; name: string },
    schoolName: string,
  ) {
    const raw = await this.issue(
      user.id,
      'INVITE',
      INVITE_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
    return this.mail.send(
      inviteEmail({
        to: user.email,
        name: user.name,
        schoolName,
        link: this.linkFor(raw),
        days: INVITE_TTL_DAYS,
        instructor: true,
      }),
    );
  }

  async sendReset(
    user: { id: string; email: string; name: string },
    ttlMinutes = RESET_TTL_MINUTES,
  ) {
    const raw = await this.issue(user.id, 'RESET', ttlMinutes * 60 * 1000);
    const validFor =
      ttlMinutes % 60 === 0 && ttlMinutes >= 120
        ? `${ttlMinutes / 60} horas`
        : ttlMinutes === 60
          ? '1 hora'
          : `${ttlMinutes} minutos`;
    return this.mail.send(
      resetEmail({
        to: user.email,
        name: user.name,
        link: this.linkFor(raw),
        validFor,
      }),
    );
  }

  /** Always resolves the same way so the endpoint does not reveal which emails exist. */
  async requestReset(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: { id: true, email: true, name: true, accessMode: true },
    });
    if (
      user &&
      user.accessMode !== 'MANAGED' &&
      !isDemoEmail(user.email) &&
      !isManagedEmail(user.email)
    )
      await this.sendReset(user);
    return { ok: true };
  }

  private async findUsable(
    raw: string,
    kind: 'password' | 'verify' = 'password',
  ) {
    if (!raw) return null;
    const token = await this.prisma.passwordToken.findUnique({
      where: { tokenHash: hashPasswordToken(raw) },
      include: {
        user: {
          select: { id: true, email: true, name: true, accessMode: true },
        },
      },
    });
    if (
      !token ||
      token.user.accessMode === 'MANAGED' ||
      token.usedAt ||
      token.expiresAt.getTime() <= Date.now()
    )
      return null;
    if ((token.purpose === 'VERIFY') !== (kind === 'verify')) return null;
    return token;
  }

  verifyLinkFor(raw: string) {
    return `${appPublicUrl()}/verificar-correo?token=${encodeURIComponent(raw)}`;
  }

  issueVerify(userId: string) {
    return this.issue(userId, 'VERIFY', VERIFY_TTL_DAYS * 24 * 60 * 60 * 1000);
  }

  /** Resends the confirmation link to whoever is signed in; a no-op once the email is confirmed. */
  async resendVerification(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, emailVerifiedAt: true },
    });
    if (!user || user.emailVerifiedAt)
      return { ok: true, alreadyVerified: true };
    if (!this.mail.enabled)
      throw new BadRequestException(
        'El envío de correos no está activo todavía.',
      );
    const raw = await this.issueVerify(user.id);
    const sent = await this.mail.send(
      verifyEmailMessage({
        to: user.email,
        name: user.name,
        link: this.verifyLinkFor(raw),
        days: VERIFY_TTL_DAYS,
      }),
    );
    if (!sent)
      throw new BadRequestException(
        'No se pudo enviar el correo. Intenta de nuevo en unos minutos.',
      );
    return { ok: true, alreadyVerified: false, email: user.email };
  }

  async verifyEmail(raw: string) {
    const token = await this.findUsable(raw, 'verify');
    if (!token) throw new BadRequestException(INVALID_LINK);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.passwordToken.update({
        where: { id: token.id },
        data: { usedAt: now },
      }),
      this.prisma.user.updateMany({
        where: {
          id: token.userId,
          email: token.user.email,
          emailVerifiedAt: null,
        },
        data: { emailVerifiedAt: now },
      }),
    ]);
    return { ok: true, email: token.user.email };
  }

  /** Invitations carry the school's name to any address, so only schools with a confirmed professor send them. */
  async assertSchoolCanInvite(dojoId: string) {
    const verified = await this.prisma.dojoMembership.count({
      where: {
        dojoId,
        role: DojoRole.PROFESSOR,
        user: { emailVerifiedAt: { not: null } },
      },
    });
    if (!verified) throw new ForbiddenException(UNVERIFIED_SCHOOL);
  }

  async inspect(raw: string) {
    const token = await this.findUsable(raw);
    if (!token) throw new BadRequestException(INVALID_LINK);
    return {
      purpose: token.purpose as PasswordTokenPurpose,
      name: token.user.name,
      email: token.user.email,
    };
  }

  async consume(raw: string, newPassword: string) {
    const token = await this.findUsable(raw);
    if (!token) throw new BadRequestException(INVALID_LINK);
    const now = new Date();
    const password = await bcrypt.hash(newPassword, 10);
    await this.prisma.$transaction([
      this.prisma.passwordToken.updateMany({
        where: { userId: token.userId, usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.user.update({
        where: { id: token.userId },
        data: { password, mustChangePassword: false },
      }),
      this.prisma.user.updateMany({
        where: { id: token.userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);
    return { ok: true, email: token.user.email };
  }
}
