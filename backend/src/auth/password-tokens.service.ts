import { BadRequestException, Injectable } from '@nestjs/common'
import * as bcrypt from 'bcrypt'
import { createHash, randomBytes } from 'crypto'
import { PrismaService } from '../prisma/prisma.service'
import { MailService } from '../mail/mail.service'
import { appPublicUrl, inviteEmail, resetEmail } from '../mail/mail.templates'
import { isDemoEmail } from '../demo/demo.catalog'

export type PasswordTokenPurpose = 'INVITE' | 'RESET'

export const INVITE_TTL_DAYS = 7
export const RESET_TTL_MINUTES = 60
export const STAFF_RESET_TTL_HOURS = 24

const INVALID_LINK = 'El enlace no es válido o ya venció. Pide uno nuevo.'

export function hashPasswordToken(raw: string) {
  return createHash('sha256').update(raw).digest('hex')
}

/** Random password nobody knows: the account stays unusable until the invite is accepted. */
export async function unusablePasswordHash() {
  return bcrypt.hash(randomBytes(32).toString('base64url'), 10)
}

@Injectable()
export class PasswordTokensService {
  constructor(
    private prisma: PrismaService,
    private mail: MailService,
  ) {}

  get mailEnabled() {
    return this.mail.enabled
  }

  async issue(userId: string, purpose: PasswordTokenPurpose, ttlMs: number) {
    const now = new Date()
    await this.prisma.passwordToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: now },
    })
    const raw = randomBytes(32).toString('base64url')
    await this.prisma.passwordToken.create({
      data: {
        userId,
        purpose,
        tokenHash: hashPasswordToken(raw),
        expiresAt: new Date(now.getTime() + ttlMs),
      },
    })
    return raw
  }

  private linkFor(raw: string) {
    return `${appPublicUrl()}/restablecer?token=${encodeURIComponent(raw)}`
  }

  async sendInvite(user: { id: string; email: string; name: string }, schoolName: string, childName?: string) {
    const raw = await this.issue(user.id, 'INVITE', INVITE_TTL_DAYS * 24 * 60 * 60 * 1000)
    return this.mail.send(
      inviteEmail({
        to: user.email,
        name: user.name,
        schoolName,
        link: this.linkFor(raw),
        days: INVITE_TTL_DAYS,
        childName,
      }),
    )
  }

  async sendInstructorInvite(user: { id: string; email: string; name: string }, schoolName: string) {
    const raw = await this.issue(user.id, 'INVITE', INVITE_TTL_DAYS * 24 * 60 * 60 * 1000)
    return this.mail.send(
      inviteEmail({
        to: user.email,
        name: user.name,
        schoolName,
        link: this.linkFor(raw),
        days: INVITE_TTL_DAYS,
        instructor: true,
      }),
    )
  }

  async sendReset(user: { id: string; email: string; name: string }, ttlMinutes = RESET_TTL_MINUTES) {
    const raw = await this.issue(user.id, 'RESET', ttlMinutes * 60 * 1000)
    const validFor =
      ttlMinutes % 60 === 0 && ttlMinutes >= 120 ? `${ttlMinutes / 60} horas` : ttlMinutes === 60 ? '1 hora' : `${ttlMinutes} minutos`
    return this.mail.send(
      resetEmail({ to: user.email, name: user.name, link: this.linkFor(raw), validFor }),
    )
  }

  /** Always resolves the same way so the endpoint does not reveal which emails exist. */
  async requestReset(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: { id: true, email: true, name: true },
    })
    if (user && !isDemoEmail(user.email)) await this.sendReset(user)
    return { ok: true }
  }

  private async findUsable(raw: string) {
    if (!raw) return null
    const token = await this.prisma.passwordToken.findUnique({
      where: { tokenHash: hashPasswordToken(raw) },
      include: { user: { select: { id: true, email: true, name: true } } },
    })
    if (!token || token.usedAt || token.expiresAt.getTime() <= Date.now()) return null
    return token
  }

  async inspect(raw: string) {
    const token = await this.findUsable(raw)
    if (!token) throw new BadRequestException(INVALID_LINK)
    return {
      purpose: token.purpose as PasswordTokenPurpose,
      name: token.user.name,
      email: token.user.email,
    }
  }

  async consume(raw: string, newPassword: string) {
    const token = await this.findUsable(raw)
    if (!token) throw new BadRequestException(INVALID_LINK)
    const now = new Date()
    const password = await bcrypt.hash(newPassword, 10)
    await this.prisma.$transaction([
      this.prisma.passwordToken.updateMany({
        where: { userId: token.userId, usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.user.update({
        where: { id: token.userId },
        data: { password, mustChangePassword: false },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ])
    return { ok: true, email: token.user.email }
  }
}
