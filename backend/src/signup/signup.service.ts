import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common'
import { DojoRole, Prisma, UserRole } from '@prisma/client'
import * as bcrypt from 'bcrypt'
import { AuthService } from '../auth/auth.service'
import { BillingService } from '../billing/billing.service'
import { isMarketplaceEnabled } from '../billing/mercadopago.client'
import { uniqueDojoSlug } from '../common/slug'
import { MailService } from '../mail/mail.service'
import { appPublicUrl, welcomeSchoolEmail } from '../mail/mail.templates'
import { PrismaService } from '../prisma/prisma.service'
import { PROCESSOR_AGREEMENT_VERSION } from '../users/users.controller'
import { SignupDto } from './signup.dto'

/** Bump together with LEGAL.updatedAt in the frontend when Terms or Privacy change materially. */
export const TERMS_VERSION = '2026-10-07'

@Injectable()
export class SignupService {
  private readonly logger = new Logger(SignupService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly billing: BillingService,
    private readonly mail: MailService,
  ) {}

  /** Styles a new school can pick: only those with grades, so students can be added right away. */
  styles() {
    return this.prisma.style.findMany({
      where: { grades: { some: {} } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    })
  }

  /** Creates the sensei, their school on the free plan, and signs them in. */
  async signup(dto: SignupDto) {
    const email = dto.email.trim().toLowerCase()
    const name = dto.name.trim()
    const dojoName = dto.dojoName.trim().replace(/\s+/g, ' ')

    const [existingUser, existingDojo, style] = await Promise.all([
      this.prisma.user.findUnique({ where: { email }, select: { id: true } }),
      this.prisma.dojo.findFirst({ where: { name: { equals: dojoName, mode: 'insensitive' } }, select: { id: true } }),
      this.prisma.style.findUnique({ where: { id: dto.styleId }, select: { id: true } }),
    ])
    if (existingUser) {
      throw new ConflictException('Ese correo ya tiene una cuenta en Dojirapp. Entra con él o usa otro correo.')
    }
    if (existingDojo) {
      throw new ConflictException(
        'Ya hay una escuela con ese nombre en Dojirapp. Agrégale la comuna o ciudad, por ejemplo "Kaizen Ñuñoa".',
      )
    }
    if (!style) throw new BadRequestException('Elige el arte marcial de la escuela.')

    const now = new Date()
    const password = await bcrypt.hash(dto.password, 10)
    const slug = await uniqueDojoSlug(this.prisma, dojoName)

    let created: { userId: string; dojoId: string }
    try {
      created = await this.prisma.$transaction(async tx => {
        const user = await tx.user.create({
          data: {
            email,
            name,
            password,
            role: UserRole.PROFESSOR,
            termsAcceptedAt: now,
            termsVersion: TERMS_VERSION,
            processorAgreementAcceptedAt: now,
            processorAgreementVersion: PROCESSOR_AGREEMENT_VERSION,
          },
          select: { id: true },
        })
        const dojo = await tx.dojo.create({ data: { name: dojoName, slug, styleId: style.id }, select: { id: true } })
        await tx.dojoMembership.create({ data: { userId: user.id, dojoId: dojo.id, role: DojoRole.PROFESSOR } })
        return { userId: user.id, dojoId: dojo.id }
      })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ese correo o esa escuela ya están en Dojirapp.')
      }
      throw error
    }

    await this.billing.ensureDefaultSubscription(created.dojoId)
    void this.mail
      .send(
        welcomeSchoolEmail({
          to: email,
          name,
          schoolName: dojoName,
          link: `${appPublicUrl()}/professor/dojos/${created.dojoId}`,
        }),
      )
      .catch(err => this.logger.warn(`Welcome email failed: ${(err as Error).message}`))

    const plan = dto.planSlug
      ? await this.prisma.billingPlan.findUnique({
          where: { slug: dto.planSlug },
          select: { slug: true, priceCents: true, requiresQuote: true, active: true },
        })
      : null
    const checkout = !!plan?.active && plan.priceCents > 0 && !plan.requiresQuote

    const tokens = await this.auth.issueTokensForUser(created.userId)
    return { ...tokens, dojoId: created.dojoId, next: checkout ? 'checkout' : 'setup', planSlug: plan?.slug ?? null }
  }

  /** What a new school still has to set up; drives the "puesta en marcha" checklist. */
  async setup(dojoId: string) {
    const [slots, feePlan, students, dojo, account] = await Promise.all([
      this.prisma.classSlot.count({ where: { dojoId, archivedAt: null } }),
      this.prisma.feePlan.count({ where: { dojoId, isDefault: true } }),
      this.prisma.dojoMembership.count({ where: { dojoId, role: DojoRole.STUDENT } }),
      this.prisma.dojo.findUnique({ where: { id: dojoId }, select: { pageEnabled: true } }),
      this.prisma.dojoPaymentAccount.count({ where: { dojoId } }),
    ])
    return {
      schedule: slots > 0,
      fees: feePlan > 0,
      students: students > 0,
      page: !!dojo?.pageEnabled,
      onlinePayments: isMarketplaceEnabled() ? account > 0 : null,
    }
  }
}
