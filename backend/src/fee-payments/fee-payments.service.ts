import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common'
import { DojoRole, LedgerStatus, PaymentStatus, type FeeCheckout } from '@prisma/client'
import { decryptSecret, encryptSecret } from '../auth/mfa.service'
import { isMarketplaceEnabled, MercadoPagoClient, type MpPayment } from '../billing/mercadopago.client'
import { parseDay } from '../finance/finance.util'
import { periodLabel } from '../fees/fees.util'
import { PrismaService } from '../prisma/prisma.service'
import { createOAuthState, readOAuthState } from './oauth-state'

const AUTH_URL = 'https://auth.mercadopago.cl/authorization'
const DEFAULT_FEE_PERCENT = 1.5
const REFRESH_BEFORE_MS = 7 * 24 * 60 * 60 * 1000
const PAID_NOTE = 'Pagada con Mercado Pago'

function appUrl() {
  return (process.env.APP_PUBLIC_URL?.trim() || 'https://dojirapp.cl').replace(/\/+$/, '')
}

function apiUrl() {
  return (process.env.API_PUBLIC_URL?.trim() || `${appUrl()}/api`).replace(/\/+$/, '')
}

export function oauthRedirectUri() {
  return `${apiUrl()}/payments/mercadopago/oauth`
}

/** Dojirapp's share of each monthly fee paid online, in percent. */
export function marketplaceFeePercent() {
  const value = Number(process.env.MP_MARKETPLACE_FEE_PERCENT)
  return Number.isFinite(value) && value >= 0 && value < 20 ? value : DEFAULT_FEE_PERCENT
}

export function marketplaceFee(amountCents: number) {
  return Math.round((amountCents * marketplaceFeePercent()) / 100)
}

function chileDay(value: string | null | undefined) {
  const date = value ? new Date(value) : new Date()
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(
    Number.isNaN(date.getTime()) ? new Date() : date,
  )
  return parseDay(day)
}

function checkoutStatus(paymentStatus: string): PaymentStatus {
  if (paymentStatus === 'approved') return PaymentStatus.PAID
  if (['rejected', 'cancelled', 'refunded', 'charged_back'].includes(paymentStatus)) return PaymentStatus.FAILED
  return PaymentStatus.PENDING
}

@Injectable()
export class FeePaymentsService {
  private readonly logger = new Logger(FeePaymentsService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly mp: MercadoPagoClient,
  ) {}

  async account(dojoId: string) {
    const account = await this.prisma.dojoPaymentAccount.findUnique({
      where: { dojoId },
      select: { nickname: true, createdAt: true },
    })
    return {
      enabled: isMarketplaceEnabled(),
      feePercent: marketplaceFeePercent(),
      account: account ? { nickname: account.nickname, connectedAt: account.createdAt } : null,
    }
  }

  connectUrl(dojoId: string, userId: string) {
    const clientId = process.env.MP_CLIENT_ID?.trim()
    if (!clientId || !isMarketplaceEnabled()) {
      throw new BadRequestException('El cobro en línea todavía no está disponible.')
    }
    const query = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      platform_id: 'mp',
      state: createOAuthState({ dojoId, userId }),
      redirect_uri: oauthRedirectUri(),
    })
    return { url: `${AUTH_URL}?${query.toString()}` }
  }

  /** Mercado Pago sends the sensei back here after they accept. Returns where to send the browser. */
  async finishConnect(code: string | undefined, state: string | undefined) {
    const data = readOAuthState(state)
    if (!data) return `${appUrl()}/?mp=error`
    const back = `${appUrl()}/dojos/${data.dojoId}/mensualidades`
    if (!code) return `${back}?mp=cancelado`

    const member = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: data.userId, dojoId: data.dojoId } },
      select: { role: true },
    })
    if (member?.role !== DojoRole.PROFESSOR) return `${back}?mp=error`

    try {
      const token = await this.mp.exchangeOAuthCode(code, oauthRedirectUri())
      const me = await this.mp.getAccount(token.access_token).catch(() => null)
      const fields = {
        externalUserId: String(token.user_id),
        nickname: me?.nickname ?? null,
        accessToken: encryptSecret(token.access_token),
        refreshToken: token.refresh_token ? encryptSecret(token.refresh_token) : null,
        expiresAt: new Date(Date.now() + token.expires_in * 1000),
        connectedById: data.userId,
      }
      await this.prisma.dojoPaymentAccount.upsert({
        where: { dojoId: data.dojoId },
        update: fields,
        create: { dojoId: data.dojoId, ...fields },
      })
      return `${back}?mp=conectado`
    } catch (error) {
      this.logger.warn(`Mercado Pago connect failed for ${data.dojoId}: ${(error as Error).message}`)
      return `${back}?mp=error`
    }
  }

  async disconnect(dojoId: string) {
    await this.prisma.dojoPaymentAccount.deleteMany({ where: { dojoId } })
    return this.account(dojoId)
  }

  /** Starts the payment of one pending monthly fee, by the student or one of their guardians. */
  async startCheckout(entryId: string, payerId: string) {
    const entry = await this.prisma.ledgerEntry.findUnique({
      where: { id: entryId },
      select: {
        id: true,
        status: true,
        amountCents: true,
        currency: true,
        period: true,
        studentId: true,
        dojoId: true,
        student: { select: { name: true } },
        dojo: { select: { name: true } },
      },
    })
    if (!entry?.studentId || !entry.period) throw new NotFoundException('Mensualidad no encontrada')
    await this.assertCanPay(payerId, entry.studentId, entry.dojoId)
    if (entry.status !== LedgerStatus.PENDING) throw new BadRequestException('Esta mensualidad ya no está pendiente')
    if (entry.amountCents <= 0) throw new BadRequestException('Esta mensualidad no tiene monto')

    const token = await this.sellerToken(entry.dojoId)
    const payer = await this.prisma.user.findUnique({ where: { id: payerId }, select: { email: true } })
    const feeCents = marketplaceFee(entry.amountCents)
    const checkout = await this.prisma.feeCheckout.create({
      data: { entryId, dojoId: entry.dojoId, payerId, amountCents: entry.amountCents, feeCents },
    })
    const back = `${appUrl()}/pago-mensualidad?pago=${checkout.id}`

    try {
      const preference = await this.mp.createPreference(token, {
        items: [
          {
            id: entry.id,
            title: `Mensualidad ${periodLabel(entry.period)} · ${entry.student?.name ?? ''} · ${entry.dojo.name}`.slice(
              0,
              250,
            ),
            quantity: 1,
            unit_price: entry.amountCents,
            currency_id: entry.currency,
          },
        ],
        ...(payer?.email ? { payer: { email: payer.email } } : {}),
        external_reference: checkout.id,
        marketplace_fee: feeCents,
        notification_url: `${apiUrl()}/payments/mercadopago/notifications?pago=${checkout.id}`,
        back_urls: { success: back, pending: back, failure: back },
        auto_return: 'approved',
      })
      await this.prisma.feeCheckout.update({ where: { id: checkout.id }, data: { preferenceId: preference.id } })
      return { url: preference.init_point }
    } catch (error) {
      await this.prisma.feeCheckout.update({ where: { id: checkout.id }, data: { status: PaymentStatus.FAILED } })
      throw error
    }
  }

  /** Re-reads the payment from Mercado Pago, for when the family comes back before the notification. */
  async sync(checkoutId: string, userId: string) {
    const checkout = await this.prisma.feeCheckout.findUnique({
      where: { id: checkoutId },
      include: { entry: { select: { studentId: true, period: true } } },
    })
    if (!checkout) throw new NotFoundException('Pago no encontrado')
    if (checkout.payerId !== userId) {
      await this.assertCanPay(userId, checkout.entry.studentId ?? '', checkout.dojoId)
    }

    let current: FeeCheckout = checkout
    if (checkout.status === PaymentStatus.PENDING) {
      const token = await this.sellerToken(checkout.dojoId)
      const payments = await this.mp.findPayments(token, checkout.id)
      const payment = payments.find(p => p.status === 'approved') ?? payments[0]
      if (payment) current = (await this.applyPayment(checkout, payment)) ?? checkout
    }
    return {
      status: current.status,
      paymentStatus: current.paymentStatus,
      amountCents: current.amountCents,
      period: checkout.entry.period ? periodLabel(checkout.entry.period) : null,
    }
  }

  /** Mercado Pago notification. Only a hint: the payment is always fetched with the school's token. */
  async handleNotification(checkoutId: string | undefined, topic: string | undefined, paymentId: string | undefined) {
    if (!checkoutId || !paymentId || (topic && topic !== 'payment')) return { ignored: true }
    const checkout = await this.prisma.feeCheckout.findUnique({ where: { id: checkoutId } })
    if (!checkout) return { ignored: true }
    const token = await this.sellerToken(checkout.dojoId)
    const payment = await this.mp.getPayment(token, paymentId)
    await this.applyPayment(checkout, payment)
    return { ok: true }
  }

  async applyPayment(checkout: FeeCheckout, payment: MpPayment) {
    if (payment.external_reference !== checkout.id) {
      this.logger.warn(`Payment ${payment.id} does not belong to fee checkout ${checkout.id}`)
      return null
    }
    const paymentId = String(payment.id)
    if (checkout.paymentId && checkout.paymentId !== paymentId && checkout.status === PaymentStatus.PAID) {
      return checkout
    }
    const status = checkoutStatus(payment.status)
    if (status === PaymentStatus.PAID && Math.round(Number(payment.transaction_amount)) !== checkout.amountCents) {
      this.logger.warn(`Payment ${paymentId} amount does not match fee checkout ${checkout.id}`)
      return null
    }

    const updated = await this.prisma.feeCheckout.update({
      where: { id: checkout.id },
      data: { status, paymentStatus: payment.status, paymentId },
    })
    const entry = await this.prisma.ledgerEntry.findUnique({
      where: { id: checkout.entryId },
      select: { status: true, note: true },
    })
    if (!entry) return updated

    if (status === PaymentStatus.PAID && entry.status === LedgerStatus.PENDING) {
      await this.prisma.ledgerEntry.update({
        where: { id: checkout.entryId },
        data: {
          status: LedgerStatus.PAID,
          paidOn: chileDay(payment.date_approved),
          note: [entry.note, PAID_NOTE].filter(Boolean).join(' · ').slice(0, 500),
        },
      })
    }
    const reversed = payment.status === 'refunded' || payment.status === 'charged_back'
    if (reversed && checkout.status === PaymentStatus.PAID && entry.status === LedgerStatus.PAID) {
      await this.prisma.ledgerEntry.update({
        where: { id: checkout.entryId },
        data: {
          status: LedgerStatus.PENDING,
          paidOn: null,
          note: (entry.note ?? '').replace(` · ${PAID_NOTE}`, '').replace(PAID_NOTE, '') || null,
        },
      })
    }
    return updated
  }

  /** Which dojos already take monthly fees online. */
  async onlineDojos(dojoIds: string[]) {
    if (!dojoIds.length || !isMarketplaceEnabled()) return new Set<string>()
    const rows = await this.prisma.dojoPaymentAccount.findMany({
      where: { dojoId: { in: dojoIds } },
      select: { dojoId: true },
    })
    return new Set(rows.map(r => r.dojoId))
  }

  private async assertCanPay(userId: string, studentId: string, dojoId: string) {
    if (userId === studentId) return
    const link = await this.prisma.guardianLink.findUnique({
      where: { guardianId_studentId_dojoId: { guardianId: userId, studentId, dojoId } },
      select: { guardianId: true },
    })
    if (!link) throw new ForbiddenException('No puedes pagar esta mensualidad')
  }

  private async sellerToken(dojoId: string) {
    const account = await this.prisma.dojoPaymentAccount.findUnique({ where: { dojoId } })
    if (!account || !isMarketplaceEnabled()) {
      throw new BadRequestException('Esta escuela todavía no recibe pagos en línea')
    }
    const expiresIn = account.expiresAt.getTime() - Date.now()
    if (expiresIn > REFRESH_BEFORE_MS || !account.refreshToken) {
      if (expiresIn <= 0) throw new BadRequestException('La escuela debe volver a conectar Mercado Pago')
      return decryptSecret(account.accessToken)
    }
    try {
      const token = await this.mp.refreshOAuthToken(decryptSecret(account.refreshToken))
      await this.prisma.dojoPaymentAccount.update({
        where: { dojoId },
        data: {
          accessToken: encryptSecret(token.access_token),
          refreshToken: token.refresh_token ? encryptSecret(token.refresh_token) : account.refreshToken,
          expiresAt: new Date(Date.now() + token.expires_in * 1000),
        },
      })
      return token.access_token
    } catch (error) {
      if (expiresIn <= 0) throw new BadRequestException('La escuela debe volver a conectar Mercado Pago')
      this.logger.warn(`Mercado Pago token refresh failed for ${dojoId}: ${(error as Error).message}`)
      return decryptSecret(account.accessToken)
    }
  }
}
