import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { CreatePrivacyRequestDto } from './dto/create-privacy-request.dto'

/** Default retention windows (months) — align with LEGAL in frontend. */
const LEAD_MONTHS = 24
const ARCO_RESOLVED_MONTHS = 24

@Injectable()
export class PrivacyService implements OnModuleInit {
  private readonly logger = new Logger(PrivacyService.name)

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    if (process.env.PRIVACY_RETENTION_ON_BOOT !== 'true') return
    try {
      const result = await this.purgeRetention()
      this.logger.log(`Retention on boot: ${JSON.stringify(result)}`)
    } catch (err) {
      this.logger.warn(`Retention on boot failed: ${(err as Error)?.message ?? err}`)
    }
  }

  createRequest(dto: CreatePrivacyRequestDto) {
    return this.prisma.privacyRequest.create({
      data: {
        kind: dto.kind,
        name: dto.name.trim(),
        email: dto.email.trim().toLowerCase(),
        detail: dto.detail?.trim() || null,
      },
      select: { id: true, createdAt: true },
    })
  }

  listRequests() {
    return this.prisma.privacyRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
  }

  async resolve(id: string) {
    return this.prisma.privacyRequest.update({
      where: { id },
      data: { status: 'RESOLVED', resolvedAt: new Date() },
    })
  }

  /**
   * Purge data past retention windows (Ley 21.719 — limitación de conservación).
   * Safe/automated: leads, resolved ARCO, expired refresh tokens.
   * Active accounts and open ARCO requests are never deleted here.
   */
  async purgeRetention(opts?: {
    leadMonths?: number
    arcoResolvedMonths?: number
  }) {
    const leadMonths = opts?.leadMonths ?? LEAD_MONTHS
    const arcoMonths = opts?.arcoResolvedMonths ?? ARCO_RESOLVED_MONTHS
    const now = Date.now()
    const leadCutoff = new Date(now - leadMonths * 30 * 24 * 60 * 60 * 1000)
    const arcoCutoff = new Date(now - arcoMonths * 30 * 24 * 60 * 60 * 1000)

    const passwordTokenCutoff = new Date(now - 7 * 24 * 60 * 60 * 1000)

    const [leads, arco, tokens, passwordTokens] = await this.prisma.$transaction([
      this.prisma.billingInquiry.deleteMany({
        where: { createdAt: { lt: leadCutoff } },
      }),
      this.prisma.privacyRequest.deleteMany({
        where: {
          status: 'RESOLVED',
          OR: [
            { resolvedAt: { lt: arcoCutoff } },
            { resolvedAt: null, createdAt: { lt: arcoCutoff } },
          ],
        },
      }),
      this.prisma.refreshToken.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: new Date() } },
            { revokedAt: { not: null, lt: leadCutoff } },
          ],
        },
      }),
      this.prisma.passwordToken.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: passwordTokenCutoff } },
            { usedAt: { lt: passwordTokenCutoff } },
          ],
        },
      }),
    ])

    return {
      ranAt: new Date().toISOString(),
      cutoffs: {
        leadsBefore: leadCutoff.toISOString(),
        arcoResolvedBefore: arcoCutoff.toISOString(),
      },
      deleted: {
        billingInquiries: leads.count,
        privacyRequestsResolved: arco.count,
        refreshTokens: tokens.count,
        passwordTokens: passwordTokens.count,
      },
    }
  }
}
