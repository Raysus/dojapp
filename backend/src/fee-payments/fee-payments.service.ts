import { paymentFinanceSnapshot } from './payment-finance'
import { randomUUID } from 'node:crypto'
import { isMinor } from '../authorization/student-access'
import { FamilyAccessService } from '../authorization/family-access.service'
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import {
  DojoRole,
  FeeMandateStatus,
  LedgerKind,
  LedgerStatus,
  PaymentStatus,
  FeePaymentProvider,
  type FeeCheckout,
  type FeeMandate,
} from '@prisma/client'
import { AuditService } from '../audit/audit.service'
import { decryptSecret, encryptSecret } from '../auth/mfa.service'
import {
  isMarketplaceEnabled,
  MercadoPagoClient,
  type MpAuthorizedPayment,
  type MpPayment,
  type MpPreapproval,
} from '../billing/mercadopago.client'
import { parseDay } from '../finance/finance.util'
import {
  chileMonth,
  dueDate,
  monthlyAmount,
  nextMonth,
  periodLabel,
  periodStart,
} from '../fees/fees.util'
import { MailService } from '../mail/mail.service'
import { adminAlertEmail, paymentAccountEmail } from '../mail/mail.templates'
import { PrismaService } from '../prisma/prisma.service'
import { createOAuthState, readOAuthState } from './oauth-state'

const AUTH_URL = 'https://auth.mercadopago.cl/authorization'
const DEFAULT_FEE_PERCENT = 1
const REFRESH_BEFORE_MS = 7 * 24 * 60 * 60 * 1000
const PAID_NOTE = 'Pagada con Mercado Pago'
const AUTO_PAID_NOTE = 'Pagada con cobro automático'
const PREAPPROVAL_TOPICS = new Set(['subscription_preapproval', 'preapproval'])
const AUTHORIZED_PAYMENT_TOPICS = new Set([
  'subscription_authorized_payment',
  'authorized_payment',
])

export const MFA_REQUIRED_FOR_PAYMENTS =
  'Activa la verificación en dos pasos en tu cuenta antes de conectar Mercado Pago.'
/** Cash and transfer payments can stay pending for days before Mercado Pago settles them. */
const IN_PROGRESS_WINDOW_MS = 3 * 24 * 60 * 60 * 1000
const IN_PROGRESS_STATUSES = new Set([
  'pending',
  'in_process',
  'authorized',
  'in_mediation',
])

type AccountChange = 'connected' | 'changed' | 'disconnected'

function appUrl() {
  return (process.env.APP_PUBLIC_URL?.trim() || 'https://dojirapp.cl').replace(
    /\/+$/,
    '',
  )
}

function apiUrl() {
  return (process.env.API_PUBLIC_URL?.trim() || `${appUrl()}/api`).replace(
    /\/+$/,
    '',
  )
}

export function oauthRedirectUri() {
  return `${apiUrl()}/payments/mercadopago/oauth`
}

/** Dojirapp's share of each monthly fee paid online, in percent. */
export function marketplaceFeePercent() {
  const value = Number(process.env.MP_MARKETPLACE_FEE_PERCENT)
  return Number.isFinite(value) && value >= 0 && value < 20
    ? value
    : DEFAULT_FEE_PERCENT
}

export function marketplaceFee(amountCents: number) {
  return Math.round((amountCents * marketplaceFeePercent()) / 100)
}

function chileDay(value: string | null | undefined) {
  const date = value ? new Date(value) : new Date()
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
  }).format(Number.isNaN(date.getTime()) ? new Date() : date)
  return parseDay(day)
}

function checkoutStatus(paymentStatus: string): PaymentStatus {
  if (paymentStatus === 'approved') return PaymentStatus.PAID
  if (
    ['rejected', 'cancelled', 'refunded', 'charged_back'].includes(
      paymentStatus,
    )
  )
    return PaymentStatus.FAILED
  return PaymentStatus.PENDING
}

@Injectable()
export class FeePaymentsService {
  private readonly logger = new Logger(FeePaymentsService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly mp: MercadoPagoClient,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly familyAccess: FamilyAccessService,
  ) {}

  async account(dojoId: string) {
    const account = await this.prisma.dojoPaymentAccount.findUnique({
      where: { dojoId },
      select: { nickname: true, createdAt: true },
    })
    return {
      enabled: isMarketplaceEnabled(),
      feePercent: marketplaceFeePercent(),
      account: account
        ? { nickname: account.nickname, connectedAt: account.createdAt }
        : null,
    }
  }

  async connectUrl(dojoId: string, userId: string) {
    const clientId = process.env.MP_CLIENT_ID?.trim()
    if (!clientId || !isMarketplaceEnabled()) {
      throw new BadRequestException(
        'El cobro en línea todavía no está disponible.',
      )
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { mfaEnabledAt: true },
    })
    if (!user?.mfaEnabledAt)
      throw new ForbiddenException(MFA_REQUIRED_FOR_PAYMENTS)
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

    const [member, current] = await Promise.all([
      this.prisma.dojoMembership.findUnique({
        where: { userId_dojoId: { userId: data.userId, dojoId: data.dojoId } },
        select: { role: true },
      }),
      this.prisma.dojoPaymentAccount.findUnique({
        where: { dojoId: data.dojoId },
        select: { externalUserId: true, updatedAt: true },
      }),
    ])
    if (member?.role !== DojoRole.PROFESSOR) return `${back}?mp=error`
    // A state works once: any change to the account after it was issued voids it.
    if (current && current.updatedAt.getTime() >= data.issuedAt)
      return `${back}?mp=error`

    try {
      const token = await this.mp.exchangeOAuthCode(code, oauthRedirectUri())
      const me = await this.mp.getAccount(token.access_token).catch(() => null)
      const fields = {
        externalUserId: String(token.user_id),
        nickname: me?.nickname ?? null,
        accessToken: encryptSecret(token.access_token),
        refreshToken: token.refresh_token
          ? encryptSecret(token.refresh_token)
          : null,
        expiresAt: new Date(Date.now() + token.expires_in * 1000),
        connectedById: data.userId,
      }
      await this.prisma.dojoPaymentAccount.upsert({
        where: { dojoId: data.dojoId },
        update: fields,
        create: { dojoId: data.dojoId, ...fields },
      })
      const change = !current
        ? 'connected'
        : current.externalUserId !== fields.externalUserId
          ? 'changed'
          : null
      if (change) {
        this.audit.record({
          dojoId: data.dojoId,
          actorId: data.userId,
          action:
            change === 'connected' ? 'payments.connect' : 'payments.change',
          entity: 'payment_account',
          summary:
            change === 'connected'
              ? 'Conectó Mercado Pago'
              : 'Cambió la cuenta de Mercado Pago',
        })
        await this.notifyAccountChange(
          data.dojoId,
          data.userId,
          change,
          fields.nickname,
        )
      }
      return `${back}?mp=conectado`
    } catch (error) {
      this.logger.warn(
        `Mercado Pago connect failed for ${data.dojoId}: ${(error as Error).message}`,
      )
      return `${back}?mp=error`
    }
  }

  async disconnect(dojoId: string, userId: string) {
    const current = await this.prisma.dojoPaymentAccount.findUnique({
      where: { dojoId },
      select: { nickname: true },
    })
    if (current) {
      await this.cancelDojoMandates(dojoId)
      await this.prisma.dojoPaymentAccount.deleteMany({ where: { dojoId } })
      this.audit.record({
        dojoId,
        actorId: userId,
        action: 'payments.disconnect',
        entity: 'payment_account',
        summary: 'Desconectó Mercado Pago',
      })
      await this.notifyAccountChange(
        dojoId,
        userId,
        'disconnected',
        current.nickname,
      )
    }
    return this.account(dojoId)
  }

  /** Every professor hears about changes to where the money goes; Dojirapp too, unless it is a first connection. */
  private async notifyAccountChange(
    dojoId: string,
    byUserId: string,
    action: AccountChange,
    nickname: string | null,
  ) {
    try {
      const [dojo, by, professors] = await Promise.all([
        this.prisma.dojo.findUnique({
          where: { id: dojoId },
          select: { name: true },
        }),
        this.prisma.user.findUnique({
          where: { id: byUserId },
          select: { name: true, email: true },
        }),
        this.prisma.dojoMembership.findMany({
          where: { dojoId, role: DojoRole.PROFESSOR },
          select: { user: { select: { email: true, name: true } } },
        }),
      ])
      const schoolName = dojo?.name ?? 'tu escuela'
      const byName = by?.name || by?.email || 'Un profesor'
      const link = `${appUrl()}/dojos/${dojoId}/mensualidades`
      const messages = professors.map(({ user }) =>
        paymentAccountEmail({
          to: user.email,
          name: user.name,
          schoolName,
          byName,
          nickname,
          action,
          link,
        }),
      )
      if (action !== 'connected') {
        messages.push(
          adminAlertEmail({
            subject: `Cuenta de cobro ${action === 'changed' ? 'cambiada' : 'desconectada'} en ${schoolName}`,
            lines: [
              `Escuela: ${schoolName} (${dojoId})`,
              `Por: ${byName} <${by?.email ?? '?'}>`,
              `Cuenta Mercado Pago: ${nickname ?? 'sin nombre'}`,
            ],
          }),
        )
      }
      await Promise.all(messages.map((message) => this.mail.send(message)))
    } catch (error) {
      this.logger.warn(
        `Payment account notice failed for ${dojoId}: ${(error as Error).message}`,
      )
    }
  }

  /** A single preference with one allocation per original charge; no combined synthetic debt. */
  async startFamilyCheckout(
    dojoId: string,
    payerId: string,
    entryIds: string[],
  ) {
    if (
      !entryIds.length ||
      entryIds.length > 30 ||
      new Set(entryIds).size !== entryIds.length
    )
      throw new BadRequestException('Selecciona entre 1 y 30 cobros distintos')
    const token = await this.sellerToken(dojoId)
    const rootId = randomUUID()
    const selected = [...entryIds].sort()
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`
      const entries: Array<{
        id: string
        title: string
        amountCents: number
        currency: string
      }> = []
      for (const entryId of selected) {
        await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id"=${entryId} FOR UPDATE`
        const entry = await tx.ledgerEntry.findFirst({
          where: {
            id: entryId,
            dojoId,
            kind: 'INCOME',
            status: 'PENDING',
            parentChargeId: null,
          },
          include: { student: { select: { name: true } } },
        })
        if (
          !entry?.studentId ||
          entry.currency !== 'CLP' ||
          entry.amountCents <= 0
        )
          throw new BadRequestException(
            'Uno de los cobros ya no está disponible. Actualiza el resumen.',
          )
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${entry.studentId} FOR UPDATE`
        const link = await tx.guardianLink.findUnique({
          where: {
            guardianId_studentId_dojoId: {
              guardianId: payerId,
              studentId: entry.studentId,
              dojoId,
            },
          },
          include: { guardian: { select: { birthDate: true } } },
        })
        const member = await tx.dojoMembership.findUnique({
          where: { userId_dojoId: { userId: entry.studentId, dojoId } },
        })
        if (
          !link?.paymentResponsible ||
          isMinor(link.guardian.birthDate) ||
          member?.role !== DojoRole.STUDENT
        )
          throw new ForbiddenException(
            'Solo el apoderado responsable puede pagar estos cobros',
          )
        if (
          entry.period &&
          (await tx.feeMandate.count({
            where: {
              dojoId,
              studentId: entry.studentId,
              status: { in: ['PENDING', 'AUTHORIZED'] },
            },
          }))
        )
          throw new BadRequestException(
            'Hay un cobro automático activo. No se puede pagar nuevamente esta mensualidad.',
          )
        entries.push({
          id: entry.id,
          title: `${entry.student?.name ?? 'Alumno'} · ${entry.title}`.slice(
            0,
            250,
          ),
          amountCents: entry.amountCents,
          currency: entry.currency,
        })
      }
      const open = await tx.feeCheckout.findMany({
        where: {
          entryId: { in: selected },
          testMode: false,
          reconciledAt: null,
          OR: [
            { status: { in: ['PENDING', 'FAILED'] } },
            {
              paymentStatus: {
                in: ['requires_review', 'completed_requires_review'],
              },
            },
          ],
        },
      })
      if (open.length) {
        const first = open[0]
        if (
          first.groupId &&
          (await tx.feeCheckout.count({
            where: { groupId: first.groupId },
          })) === selected.length &&
          first.payerId === payerId &&
          first.checkoutUrl &&
          open.length === selected.length &&
          open.every(
            (c) => c.groupId === first.groupId && c.status === 'PENDING',
          )
        )
          return { entries, root: first, reused: true }
        throw new BadRequestException(
          'Hay un intento de pago por confirmar. Revisa su resultado antes de iniciar otro.',
        )
      }
      const total = entries.reduce((n, e) => n + e.amountCents, 0)
      if (!Number.isSafeInteger(total) || total > 10000000)
        throw new BadRequestException(
          'El total supera el máximo permitido por operación',
        )
      let root: FeeCheckout | undefined
      const groupFee = marketplaceFee(total)
      let feeRemaining = groupFee
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i]
        const fee = i === entries.length - 1 ? feeRemaining : Math.floor(groupFee * entry.amountCents / total)
        feeRemaining -= fee
        const checkout = await tx.feeCheckout.create({
          data: {
            ...(i === 0 ? { id: rootId } : {}),
            groupId: rootId,
            groupTotalCents: total,
            dojoId,
            entryId: entry.id,
            payerId,
            amountCents: entry.amountCents,
            feeCents: fee,
          },
        })
        if (i === 0) root = checkout
      }
      return { entries, root: root!, reused: false }
    })
    if (result.reused) return { url: result.root.checkoutUrl! }
    const back = `${appUrl()}/pago-mensualidad?pago=${rootId}`
    const payer = await this.prisma.user.findUnique({
      where: { id: payerId },
      select: { email: true },
    })
    try {
      const preference = await this.mp.createPreference(token, {
        items: result.entries.map((e) => ({
          id: e.id,
          title: e.title,
          quantity: 1,
          unit_price: e.amountCents,
          currency_id: e.currency,
        })),
        ...(payer?.email ? { payer: { email: payer.email } } : {}),
        external_reference: rootId,
        marketplace_fee: marketplaceFee(result.root.groupTotalCents!),
        notification_url: `${apiUrl()}/payments/mercadopago/notifications?pago=${rootId}`,
        back_urls: { success: back, pending: back, failure: back },
        auto_return: 'approved',
        expires: true,
        expiration_date_from: new Date().toISOString(),
        expiration_date_to: new Date(
          Date.now() + 24 * 60 * 60_000,
        ).toISOString(),
      })
      await this.prisma.feeCheckout.updateMany({
        where: { groupId: rootId },
        data: {
          preferenceId: preference.id,
          checkoutUrl: preference.init_point,
        },
      })
      return { url: preference.init_point }
    } catch (error) {
      // A timeout is ambiguous: keep the reservation until the provider can be consulted.
      await this.prisma.feeCheckout.updateMany({
        where: { groupId: rootId },
        data: { paymentStatus: 'requires_review' },
      })
      throw error
    }
  }

  private async applyFamilyPayment(checkout: FeeCheckout, payment: MpPayment) {
    const rootId = checkout.groupId!
    if (payment.external_reference !== rootId) return null
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${checkout.dojoId} FOR NO KEY UPDATE`
      const allocations = await tx.feeCheckout.findMany({
        where: { groupId: rootId },
        orderBy: { entryId: 'asc' },
      })
      const root = allocations.find((c) => c.id === rootId)
      if (!root) return null
      if (
        root.status === 'PAID' &&
        root.paymentId &&
        root.paymentId !== String(payment.id)
      ) {
        if (payment.status === 'approved') {
          await tx.feeCheckout.updateMany({ where: { groupId: rootId }, data: { paymentStatus: 'completed_requires_review', reconciledAt: null } })
          await tx.auditEvent.create({
            data: {
              dojoId: root.dojoId,
              entity: 'FEE_CHECKOUT',
              entityId: rootId,
              action: 'payment.duplicate_review',
              summary:
                `Otro pago aprobado (${payment.id}) para el mismo grupo. Revisar devolución en el proveedor.`,
            },
          })
          return { ...root, paymentStatus: 'completed_requires_review' }
        }
        return root
      }
      if (root.paymentId === String(payment.id)) {
        await tx.feeCheckout.update({ where: { id: rootId }, data: { financeSnapshot: paymentFinanceSnapshot(payment) } })
      }
      if (
        root.status === 'PAID' &&
        !['refunded', 'charged_back'].includes(payment.status)
      )
        return root
      const approved = payment.status === 'approved'
      if (
        approved &&
        (payment.currency_id !== 'CLP' ||
          Number(payment.transaction_amount) !== root.groupTotalCents)
      )
        throw new BadRequestException(
          'El monto o moneda del pago no coincide con el grupo',
        )
      let mismatch = false
      for (const c of allocations) {
        await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id"=${c.entryId} FOR UPDATE`
        const entry = await tx.ledgerEntry.findUniqueOrThrow({
          where: { id: c.entryId },
        })
        if (
          approved &&
          (entry.status !== 'PENDING' ||
            entry.amountCents !== c.amountCents ||
            entry.currency !== 'CLP' ||
            c.reconciledAt)
        )
          mismatch = true
      }
      if (approved && !mismatch)
        for (const c of allocations) {
          await tx.ledgerEntry.update({
            where: { id: c.entryId },
            data: { status: 'PAID', paidOn: chileDay(payment.date_approved) },
          })
        }
      // Reversals need an explicit review; never reopen a family debt automatically.
      const review =
        mismatch || ['refunded', 'charged_back'].includes(payment.status)
      const status = approved
        ? PaymentStatus.PAID
        : review
          ? root.status
          : checkoutStatus(payment.status)
      await tx.feeCheckout.updateMany({
        where: { groupId: rootId },
        data: {
          status,
          paymentStatus: review ? 'completed_requires_review' : payment.status,
          ...(review ? { reconciledAt: null } : {}),
        },
      })
      const updated = await tx.feeCheckout.update({
        where: { id: rootId },
        data: { paymentId: String(payment.id), financeSnapshot: paymentFinanceSnapshot(payment) },
      })
      await tx.auditEvent.create({
        data: {
          dojoId: root.dojoId,
          entity: 'FEE_CHECKOUT',
          entityId: rootId,
          action: review ? 'family.checkout.review' : 'family.checkout.sync',
          summary: `${allocations.length} cobros · ${approved && !review ? 'pago confirmado y distribuido' : review ? 'requiere conciliación' : 'resultado consultado'}`,
        },
      })
      return updated
    })
  }

  async refreshFinance(checkout: FeeCheckout) {
    const payment = await this.mp.getPayment(await this.sellerToken(checkout.dojoId), checkout.paymentId!)
    if (String(payment.id) !== checkout.paymentId || payment.currency_id !== 'CLP' ||
        Number(payment.transaction_amount) !== (checkout.groupTotalCents ?? checkout.amountCents))
      throw new BadRequestException('El pago consultado no coincide con la operación')
    // This refresh never changes debts, payment status or school balances.
    await this.prisma.feeCheckout.updateMany({
      where: { id: checkout.id, paymentId: checkout.paymentId },
      data: { financeSnapshot: paymentFinanceSnapshot(payment) },
    })
  }

  async reconciliationList(dojoId: string) {
    const rows = await this.prisma.feeCheckout.findMany({
      where: {
        dojoId,
        testMode: false,
        reconciledAt: null,
        AND: [
          {
            OR: [
              { groupId: null },
              { id: { equals: this.prisma.feeCheckout.fields.groupId } },
            ],
          },
        ],
        OR: [
          { status: 'PENDING' },
          { status: 'FAILED' },
          {
            paymentStatus: {
              in: ['requires_review', 'completed_requires_review'],
            },
          },
        ],
      },
      include: { entry: { select: { title: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    return rows
      .filter((c) => !c.groupId || c.id === c.groupId)
      .map((c) => ({
        id: c.id,
        title: c.groupId ? 'Pago conjunto de la familia' : c.entry.title,
        amountCents: c.groupTotalCents ?? c.amountCents,
        status: c.status,
        paymentStatus: c.paymentStatus,
        createdAt: c.createdAt,
        canCloseLink:
          c.provider === 'MERCADOPAGO' &&
          !!c.preferenceId &&
          c.status !== 'PAID',
        provider:
          c.provider === 'MERCADOPAGO' ? 'Mercado Pago' : 'Pago en línea',
      }))
  }

  async reconcile(
    dojoId: string,
    checkoutId: string,
    actorId: string,
    closeLink = false,
  ) {
    const checkout = await this.prisma.feeCheckout.findFirst({
      where: { id: checkoutId, dojoId, testMode: false },
    })
    if (!checkout || (checkout.groupId && checkout.groupId !== checkout.id))
      throw new NotFoundException('Intento no encontrado')
    if (checkout.provider !== 'MERCADOPAGO')
      return {
        message:
          'Este intento requiere revisión con el proveedor. Conserva la referencia; el cobro sigue protegido.',
      }
    const token = await this.sellerToken(dojoId)
    if (closeLink && checkout.preferenceId)
      await this.mp.expirePreference(token, checkout.preferenceId)
    const payments = await this.mp.findPayments(
      token,
      checkout.groupId ?? checkout.id,
    )
    const relevant = payments.filter(
      (p) => p.external_reference === checkout.id,
    )
    // Process all approvals and reversals, not only the newest rejected retry.
    for (const payment of relevant.filter(
      (p) =>
        p.status === 'approved' ||
        p.status === 'refunded' ||
        p.status === 'charged_back',
    ))
      await this.applyPayment(checkout, payment)
    if (
      relevant.some(
        (p) =>
          p.status === 'approved' ||
          IN_PROGRESS_STATUSES.has(p.status) ||
          p.status === 'refunded' ||
          p.status === 'charged_back',
      )
    )
      return {
        message:
          'Resultado actualizado. Los pagos en proceso, devoluciones y diferencias conservan su protección.',
      }
    if (!checkout.preferenceId)
      return {
        message:
          'No se confirmó el enlace del proveedor. Conserva la referencia y consulta con soporte antes de repetir el cobro.',
      }
    const preference = await this.mp.getPreference(token, checkout.preferenceId)
    const expired =
      preference.external_reference === checkout.id &&
      preference.expires === true &&
      !!preference.expiration_date_to &&
      Date.parse(preference.expiration_date_to) < Date.now() - 30 * 60_000
    if (!expired)
      return {
        message: closeLink
          ? 'Se solicitó cerrar el enlace. Espera al menos 30 minutos y vuelve a verificar; los cobros siguen protegidos.'
          : 'No hay un pago confirmado. El enlace sigue vigente o en espera de confirmación; puedes solicitar su cierre.',
      }
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`
      const ids = await tx.feeCheckout.findMany({
        where: checkout.groupId
          ? { groupId: checkout.id }
          : { id: checkout.id },
        orderBy: { entryId: 'asc' },
      })
      for (const c of ids)
        await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id"=${c.entryId} FOR UPDATE`
      if (
        ids.some(
          (c) =>
            c.status === 'PAID' ||
            c.paymentStatus === 'completed_requires_review' ||
            (c.paymentStatus && IN_PROGRESS_STATUSES.has(c.paymentStatus)),
        )
      )
        throw new BadRequestException(
          'El intento cambió. Actualiza su resultado.',
        )
      await tx.feeCheckout.updateMany({
        where: { id: { in: ids.map((c) => c.id) } },
        data: {
          status: 'FAILED',
          paymentStatus: 'closed_without_payment',
          reconciledAt: new Date(),
        },
      })
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'FEE_CHECKOUT',
          entityId: checkout.id,
          action: 'payment.reconciled',
          summary:
            'Enlace vencido verificado sin pagos en proceso. Se habilitan ajustes; se conserva el intento y sus confirmaciones tardías.',
        },
      })
    })
    return {
      message:
        'Enlace vencido y sin pagos en proceso. Ya puedes registrar el pago por transferencia o efectivo.',
    }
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
        kind: true,
        title: true,
        studentId: true,
        dojoId: true,
        student: { select: { name: true } },
        dojo: { select: { name: true } },
      },
    })
    if (!entry?.studentId || entry.kind !== LedgerKind.INCOME)
      throw new NotFoundException('Cobro no encontrado')
    await this.assertCanPay(payerId, entry.studentId, entry.dojoId)
    if (entry.status !== LedgerStatus.PENDING)
      throw new BadRequestException('Este cobro ya no está pendiente')
    if (entry.amountCents <= 0)
      throw new BadRequestException('Este cobro no tiene monto')

    const token = await this.sellerToken(entry.dojoId)
    await this.assertNoPaymentInProgress(entry.id, token)
    const payer = await this.prisma.user.findUnique({
      where: { id: payerId },
      select: { email: true },
    })
    const feeCents = marketplaceFee(entry.amountCents)
    const checkout = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${entry.dojoId} FOR NO KEY UPDATE`
      await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id" = ${entryId} FOR UPDATE`
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${entry.studentId!} FOR UPDATE`
      await this.assertCanPay(payerId, entry.studentId!, entry.dojoId)
      const current = await tx.ledgerEntry.findUnique({
        where: { id: entryId },
      })
      if (
        !current ||
        current.status !== LedgerStatus.PENDING ||
        current.amountCents !== entry.amountCents
      )
        throw new BadRequestException('El cobro cambió. Actualiza la página.')
      if (
        entry.period &&
        (await tx.feeMandate.count({
          where: {
            dojoId: entry.dojoId,
            studentId: entry.studentId!,
            status: { in: ['PENDING', 'AUTHORIZED'] },
          },
        }))
      )
        throw new BadRequestException(
          'Hay un cobro automático activo para esta mensualidad. No inicies otro pago.',
        )
      const pending = await tx.feeCheckout.findFirst({
        where: {
          entryId,
          reconciledAt: null,
          testMode: false,
          OR: [
            { status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } },
            {
              paymentStatus: {
                in: ['requires_review', 'completed_requires_review'],
              },
            },
          ],
        },
        orderBy: { createdAt: 'desc' },
      })
      if (
        pending?.provider === FeePaymentProvider.TUU ||
        (pending &&
          (!pending.preferenceId ||
            pending.status !== PaymentStatus.PENDING ||
            pending.paymentStatus === 'requires_review' ||
            pending.paymentStatus === 'completed_requires_review'))
      )
        throw new BadRequestException(
          'Ya hay un intento de pago pendiente. Espera su confirmación antes de pagar de nuevo.',
        )
      if (pending?.checkoutUrl && pending.payerId === payerId) return pending
      if (pending)
        throw new BadRequestException(
          'Ya hay un intento de pago de otro responsable. Consulta su resultado antes de continuar.',
        )
      return tx.feeCheckout.create({
        data: {
          entryId,
          dojoId: entry.dojoId,
          payerId,
          amountCents: entry.amountCents,
          feeCents,
        },
      })
    })
    if (checkout.checkoutUrl) return { url: checkout.checkoutUrl }
    const back = `${appUrl()}/pago-mensualidad?pago=${checkout.id}`

    try {
      const preference = await this.mp.createPreference(token, {
        items: [
          {
            id: entry.id,
            title:
              `${entry.title || (entry.period ? `Mensualidad ${periodLabel(entry.period)}` : 'Cobro')} · ${entry.dojo.name}`.slice(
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
        expires: true,
        expiration_date_from: new Date().toISOString(),
        expiration_date_to: new Date(
          Date.now() + 24 * 60 * 60_000,
        ).toISOString(),
      })
      await this.prisma.feeCheckout.update({
        where: { id: checkout.id },
        data: {
          preferenceId: preference.id,
          checkoutUrl: preference.init_point,
        },
      })
      return { url: preference.init_point }
    } catch (error) {
      await this.prisma.feeCheckout.update({
        where: { id: checkout.id },
        data: { paymentStatus: 'requires_review' },
      })
      throw error
    }
  }

  /** A second checkout while the first payment settles would charge the family twice. */
  private async assertNoPaymentInProgress(entryId: string, token: string) {
    const recent = await this.prisma.feeCheckout.findMany({
      where: {
        entryId,
        provider: FeePaymentProvider.MERCADOPAGO,
        status: PaymentStatus.PENDING,
        preferenceId: { not: null },
        createdAt: { gte: new Date(Date.now() - IN_PROGRESS_WINDOW_MS) },
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    })
    for (const checkout of recent) {
      const payments = await this.mp.findPayments(
        token,
        checkout.groupId ?? checkout.id,
      )
      const payment =
        payments.find((p) => p.status === 'approved') ??
        payments.find((p) => IN_PROGRESS_STATUSES.has(p.status))
      if (!payment) continue
      await this.applyPayment(checkout, payment)
      if (payment.status === 'approved')
        throw new BadRequestException('Esta mensualidad ya está pagada')
      throw new BadRequestException(
        'Ya hay un pago en proceso para esta mensualidad. Espera la confirmación de Mercado Pago antes de pagar de nuevo.',
      )
    }
  }

  /** Re-reads the payment from Mercado Pago, for when the family comes back before the notification. */
  async sync(checkoutId: string, userId: string) {
    const checkout = await this.prisma.feeCheckout.findUnique({
      where: { id: checkoutId },
      include: {
        entry: { select: { studentId: true, period: true, title: true } },
      },
    })
    if (!checkout) throw new NotFoundException('Pago no encontrado')
    if (checkout.payerId !== userId) {
      await this.assertCanPay(
        userId,
        checkout.entry.studentId ?? '',
        checkout.dojoId,
      )
    }

    let current: FeeCheckout = checkout
    if (
      checkout.provider !== FeePaymentProvider.TUU &&
      checkout.status === PaymentStatus.PENDING
    ) {
      const token = await this.sellerToken(checkout.dojoId)
      const payments = await this.mp.findPayments(
        token,
        checkout.groupId ?? checkout.id,
      )
      const payment =
        payments.find((p) => p.status === 'approved') ?? payments[0]
      if (payment)
        current = (await this.applyPayment(checkout, payment)) ?? checkout
    }
    return {
      status: current.status,
      provider: checkout.provider,
      testMode: checkout.testMode,
      reference: checkout.id,
      title: checkout.groupId
        ? 'Pago conjunto de la familia'
        : checkout.entry.title,
      paymentStatus: current.paymentStatus,
      amountCents: current.groupTotalCents ?? current.amountCents,
      period: checkout.entry.period ? periodLabel(checkout.entry.period) : null,
      familyReturn:
        checkout.entry.studentId && checkout.entry.studentId !== userId
          ? { studentId: checkout.entry.studentId, dojoId: checkout.dojoId }
          : null,
    }
  }

  /** Mercado Pago notification. Only a hint: the payment is always fetched with the school's token. */
  async handleNotification(
    checkoutId: string | undefined,
    topic: string | undefined,
    paymentId: string | undefined,
  ) {
    if (!checkoutId || !paymentId || (topic && topic !== 'payment'))
      return { ignored: true }
    const checkout = await this.prisma.feeCheckout.findUnique({
      where: { id: checkoutId },
    })
    if (!checkout || checkout.provider === FeePaymentProvider.TUU)
      return { ignored: true }
    const token = await this.sellerToken(checkout.dojoId)
    const payment = await this.mp.getPayment(token, paymentId)
    await this.applyPayment(checkout, payment)
    return { ok: true }
  }

  async applyPayment(checkout: FeeCheckout, payment: MpPayment) {
    if (checkout.provider === FeePaymentProvider.TUU) return null
    if (checkout.groupId) return this.applyFamilyPayment(checkout, payment)
    if (payment.external_reference !== checkout.id) {
      this.logger.warn(
        `Payment ${payment.id} does not belong to fee checkout ${checkout.id}`,
      )
      return null
    }
    const paymentId = String(payment.id)
    const status = checkoutStatus(payment.status)
    if (
      status === PaymentStatus.PAID &&
      Number(payment.transaction_amount) !== checkout.amountCents
    ) {
      this.logger.warn(
        `Payment ${paymentId} amount does not match fee checkout ${checkout.id}`,
      )
      return null
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${checkout.dojoId} FOR NO KEY UPDATE`
      await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id"=${checkout.entryId} FOR UPDATE`
      const current = await tx.feeCheckout.findUnique({
        where: { id: checkout.id },
      })
      if (!current) return null
      if (
        current.paymentId &&
        current.paymentId !== paymentId &&
        current.status === PaymentStatus.PAID
      ) {
        if (status !== PaymentStatus.PAID) return current
        await tx.auditEvent.create({ data: { dojoId: checkout.dojoId, entity: 'FEE_CHECKOUT', entityId: checkout.id, action: 'payment.duplicate_review', summary: `Otro pago aprobado (${paymentId}) para el mismo cobro. Revisar devolución en el proveedor.` } })
        return tx.feeCheckout.update({ where: { id: checkout.id }, data: { paymentStatus: 'completed_requires_review', reconciledAt: null } })
      }
      const reversed = ['refunded', 'charged_back'].includes(payment.status)
      if (current.status === PaymentStatus.PAID && !reversed) {
        return tx.feeCheckout.update({ where: { id: current.id }, data: { financeSnapshot: paymentFinanceSnapshot(payment) } })
      }
      const entry = await tx.ledgerEntry.findUnique({
        where: { id: checkout.entryId },
      })
      const mismatch =
        status === PaymentStatus.PAID &&
        (!entry ||
          entry.status !== LedgerStatus.PENDING ||
          entry.amountCents !== current.amountCents ||
          !!current.reconciledAt ||
          (payment.currency_id != null &&
            payment.currency_id !== entry.currency))
      const review = mismatch || reversed
      const updated = await tx.feeCheckout.update({
        where: { id: checkout.id },
        data: {
          status: reversed ? current.status : status,
          paymentStatus: review ? 'completed_requires_review' : payment.status,
          paymentId,
          financeSnapshot: paymentFinanceSnapshot(payment),
          ...(review ? { reconciledAt: null } : {}),
        },
      })
      if (status === PaymentStatus.PAID && !review && entry) {
        await tx.ledgerEntry.update({
          where: { id: checkout.entryId },
          data: {
            status: LedgerStatus.PAID,
            paidOn: chileDay(payment.date_approved),
            note: [entry.note, PAID_NOTE]
              .filter(Boolean)
              .join(' · ')
              .slice(0, 500),
          },
        })
      }
      if (review)
        await tx.auditEvent.create({
          data: {
            dojoId: checkout.dojoId,
            entity: 'FEE_CHECKOUT',
            entityId: checkout.id,
            action: 'payment.review',
            summary:
              'Pago confirmado con diferencia o devolución. Se conserva la deuda y el historial para conciliación.',
          },
        })
      return updated
    })
  }

  /** Which dojos already take monthly fees online. */
  async onlineDojos(dojoIds: string[]) {
    if (!dojoIds.length || !isMarketplaceEnabled()) return new Set<string>()
    const rows = await this.prisma.dojoPaymentAccount.findMany({
      where: { dojoId: { in: dojoIds } },
      select: { dojoId: true },
    })
    return new Set(rows.map((r) => r.dojoId))
  }

  /** Family authorizes a monthly charge; Mercado Pago then pays each due on its own. */
  async startMandate(dojoId: string, studentId: string, payerId: string) {
    await this.assertCanPay(payerId, studentId, dojoId)
    const fee = await this.currentFee(dojoId, studentId)
    if (!fee?.amount)
      throw new BadRequestException(
        'Esta escuela no tiene un monto de mensualidad para autorizar.',
      )
    const token = await this.sellerToken(dojoId)
    const payer = await this.prisma.user.findUnique({
      where: { id: payerId },
      select: { email: true },
    })
    if (!payer?.email)
      throw new BadRequestException(
        'Tu cuenta no tiene correo para autorizar el cobro.',
      )

    const active = await this.prisma.feeMandate.findFirst({
      where: { dojoId, studentId, status: FeeMandateStatus.AUTHORIZED },
    })
    if (active)
      throw new BadRequestException(
        'El cobro automático ya está activo para esta mensualidad.',
      )

    await this.cancelOpenMandates(dojoId, studentId, token)

    const currentDue = await this.prisma.ledgerEntry.findFirst({
      where: { dojoId, studentId, period: chileMonth() },
      select: { status: true },
    })
    const start =
      currentDue?.status === LedgerStatus.PAID
        ? dueDate(nextMonth(chileMonth()), 5)
        : null

    const mandate = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR NO KEY UPDATE`
      const adjustedDue = await tx.familyLedgerAdjustment.count({
        where: {
          entry: {
            dojoId,
            studentId,
            period: chileMonth(),
            status: LedgerStatus.PENDING,
          },
        },
      })
      if (adjustedDue)
        throw new BadRequestException(
          'Completa el saldo de este mes antes de activar el cobro automático; tiene abonos o descuentos familiares.',
        )
      const pendingPayment = await tx.feeCheckout.count({
        where: {
          dojoId,
          testMode: false,
          reconciledAt: null,
          OR: [{ status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } }, { paymentStatus: { in: ['requires_review', 'completed_requires_review'] } }],
          entry: { studentId, period: { not: null } },
        },
      })
      if (pendingPayment)
        throw new BadRequestException(
          'Hay un pago en línea pendiente de conciliación. Confirma su resultado antes de autorizar el cobro automático.',
        )
      return tx.feeMandate.create({
        data: {
          dojoId,
          studentId,
          payerId,
          amountCents: fee.amount!,
          requestedFeeCents: marketplaceFee(fee.amount!),
          currency: fee.currency,
        },
      })
    })
    const body = {
      reason: `Mensualidad · ${fee.studentName} · ${fee.dojoName}`.slice(
        0,
        120,
      ),
      external_reference: mandate.id,
      payer_email: payer.email,
      back_url: `${appUrl()}/pago-mensualidad?cobro=${mandate.id}`,
      auto_recurring: {
        frequency: 1 as const,
        frequency_type: 'months' as const,
        transaction_amount: fee.amount,
        currency_id: fee.currency,
        ...(start ? { start_date: start.toISOString() } : {}),
      },
      status: 'pending' as const,
      marketplace_fee: marketplaceFee(fee.amount),
    }
    try {
      const preapproval = await this.createSellerPreapproval(token, body)
      await this.prisma.feeMandate.update({
        where: { id: mandate.id },
        data: { externalId: preapproval.id },
      })
      if (!preapproval.init_point) {
        throw new BadRequestException(
          'Mercado Pago no entregó el enlace. Intenta de nuevo.',
        )
      }
      return { url: preapproval.init_point }
    } catch (error) {
      await this.prisma.feeMandate.update({
        where: { id: mandate.id },
        data: { status: FeeMandateStatus.CANCELLED },
      })
      throw error
    }
  }

  async cancelMandate(dojoId: string, studentId: string, userId: string) {
    const mandate = await this.prisma.feeMandate.findFirst({
      where: {
        dojoId,
        studentId,
        status: { in: [FeeMandateStatus.PENDING, FeeMandateStatus.AUTHORIZED] },
      },
    })
    if (!mandate)
      throw new NotFoundException('No hay un cobro automático activo')
    if (
      !(await this.familyAccess.canManageMandate(
        userId,
        studentId,
        dojoId,
        mandate.payerId,
      ))
    )
      throw new ForbiddenException(
        'Solo el adulto que autorizó el cobro puede cancelarlo; el responsable puede cancelar uno antiguo registrado a nombre del menor',
      )
    await this.cancelMandateRow(mandate)
    return { ok: true }
  }

  async syncMandate(mandateId: string, userId: string) {
    const mandate = await this.prisma.feeMandate.findUnique({
      where: { id: mandateId },
    })
    if (!mandate) throw new NotFoundException('Autorización no encontrada')
    await this.assertCanPay(userId, mandate.studentId, mandate.dojoId)
    if (mandate.externalId && mandate.status !== FeeMandateStatus.CANCELLED) {
      const token = await this.sellerToken(mandate.dojoId)
      const preapproval = await this.mp.getPreapproval(
        mandate.externalId,
        token,
      )
      await this.applyMandatePreapproval(mandate, preapproval)
      const charges = await this.mp
        .findAuthorizedPayments(mandate.externalId, token)
        .catch(() => [])
      for (const charge of charges)
        await this.applyMandateCharge(mandate.id, charge)
    }
    const current = await this.prisma.feeMandate.findUnique({
      where: { id: mandateId },
    })
    return {
      familyReturn:
        mandate.studentId !== userId
          ? { studentId: mandate.studentId, dojoId: mandate.dojoId }
          : null,
      status: current?.status ?? mandate.status,
      amountCents: current?.amountCents ?? mandate.amountCents,
    }
  }

  async handleSubscriptionNotification(
    topic: string | undefined,
    dataId: string | undefined,
  ) {
    if (!topic || !dataId) return { ignored: true }
    if (PREAPPROVAL_TOPICS.has(topic)) {
      const mandate = await this.prisma.feeMandate.findFirst({
        where: { OR: [{ externalId: dataId }, { id: dataId }] },
      })
      if (!mandate?.externalId) return { ignored: true }
      const token = await this.sellerToken(mandate.dojoId)
      await this.applyMandatePreapproval(
        mandate,
        await this.mp.getPreapproval(mandate.externalId, token),
      )
      return { ok: true }
    }
    if (AUTHORIZED_PAYMENT_TOPICS.has(topic)) {
      const payment = await this.findSellerAuthorizedPayment(dataId)
      if (!payment) return { ignored: true }
      const mandate = await this.prisma.feeMandate.findUnique({
        where: { externalId: payment.preapproval_id },
      })
      if (!mandate) return { ignored: true }
      await this.applyMandateCharge(mandate.id, payment)
      return { ok: true }
    }
    return { ignored: true }
  }

  private async applyMandatePreapproval(
    mandate: FeeMandate,
    preapproval: MpPreapproval,
  ) {
    if (
      preapproval.status === 'authorized' &&
      mandate.status !== FeeMandateStatus.AUTHORIZED
    ) {
      await this.prisma.feeMandate.update({
        where: { id: mandate.id },
        data: {
          status: FeeMandateStatus.AUTHORIZED,
          externalId: preapproval.id,
          nextChargeAt: preapproval.next_payment_date
            ? new Date(preapproval.next_payment_date)
            : mandate.nextChargeAt,
        },
      })
    }
    if (
      (preapproval.status === 'cancelled' || preapproval.status === 'paused') &&
      mandate.status !== FeeMandateStatus.CANCELLED
    ) {
      await this.prisma.feeMandate.update({
        where: { id: mandate.id },
        data: { status: FeeMandateStatus.CANCELLED, nextChargeAt: null },
      })
    }
  }

  private async applyMandateCharge(
    mandateId: string,
    payment: MpAuthorizedPayment,
  ) {
    const mandate = await this.prisma.feeMandate.findUnique({
      where: { id: mandateId },
    })
    if (!mandate || mandate.status === FeeMandateStatus.CANCELLED) return
    if (payment.payment?.status !== 'approved') return
    const amount = Math.round(Number(payment.transaction_amount) || 0)
    if (!amount) return
    const when = payment.debit_date ?? payment.date_created ?? undefined
    const period = chileMonth(when ? new Date(when) : new Date())
    const entry = await this.ensureDue(mandate, period, amount)
    if (!entry) return

    const existing = await this.prisma.feeCheckout.findFirst({
      where: { paymentId: String(payment.payment.id ?? payment.id) },
    })
    if (existing) {
      try { await this.refreshFinance(existing) } catch { this.logger.warn('No se pudo actualizar el detalle financiero del cobro automático') }
      return
    }

    const feeCents = mandate.requestedFeeCents == null
      ? marketplaceFee(amount)
      : Math.round(amount * mandate.requestedFeeCents / mandate.amountCents)
    const checkout = await this.prisma.feeCheckout.create({
      data: {
        entryId: entry.id,
        dojoId: mandate.dojoId,
        payerId: mandate.payerId,
        amountCents: amount,
        feeCents,
        status: PaymentStatus.PAID,
        paymentStatus: payment.payment.status,
        paymentId: String(payment.payment.id ?? payment.id),
      },
    })
    await this.applyPayment(
      {
        ...checkout,
        status: PaymentStatus.PENDING,
        paymentId: null,
        paymentStatus: null,
      },
      {
        id: payment.payment.id ?? payment.id,
        status: 'approved',
        transaction_amount: amount,
        external_reference: checkout.id,
        date_approved: payment.debit_date ?? payment.date_created ?? null,
      },
    )
    try { await this.refreshFinance(checkout) } catch { this.logger.warn('Cobro automático registrado con desglose financiero sin confirmar') }
    const row = await this.prisma.ledgerEntry.findUnique({
      where: { id: entry.id },
      select: { note: true },
    })
    if (row && !row.note?.includes(AUTO_PAID_NOTE)) {
      await this.prisma.ledgerEntry.update({
        where: { id: entry.id },
        data: {
          note: (row.note ?? '').includes(AUTO_PAID_NOTE)
            ? row.note
            : (row.note ?? '').replace(PAID_NOTE, AUTO_PAID_NOTE) ||
              AUTO_PAID_NOTE,
        },
      })
    }
  }

  private async ensureDue(
    mandate: FeeMandate,
    period: string,
    amountCents: number,
  ) {
    const existing = await this.prisma.ledgerEntry.findFirst({
      where: { dojoId: mandate.dojoId, studentId: mandate.studentId, period },
    })
    if (existing)
      return existing.status === LedgerStatus.CANCELLED ? null : existing

    const fee = await this.currentFee(mandate.dojoId, mandate.studentId)
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: mandate.dojoId },
      select: { feeDueDay: true, organizationId: true, name: true },
    })
    const student = await this.prisma.user.findUnique({
      where: { id: mandate.studentId },
      select: { name: true },
    })
    const author =
      mandate.payerId ||
      (
        await this.prisma.dojoMembership.findFirst({
          where: {
            dojoId: mandate.dojoId,
            role: { in: [DojoRole.PROFESSOR, DojoRole.INSTRUCTOR] },
          },
          select: { userId: true },
        })
      )?.userId
    if (!dojo || !student || !author) return null
    const created = await this.prisma.ledgerEntry.create({
      data: {
        kind: LedgerKind.INCOME,
        status: LedgerStatus.PENDING,
        category: 'mensualidad',
        title: `Mensualidad ${periodLabel(period)} · ${student.name}`.slice(
          0,
          120,
        ),
        amountCents: fee?.amount || amountCents,
        occurredOn: periodStart(period),
        dueOn: dueDate(period, dojo.feeDueDay),
        dojoId: mandate.dojoId,
        organizationId: dojo.organizationId,
        createdById: author,
        studentId: mandate.studentId,
        period,
      },
    })
    return created
  }

  private async currentFee(dojoId: string, studentId: string) {
    const member = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId } },
      select: {
        role: true,
        user: { select: { name: true } },
        dojo: { select: { name: true } },
      },
    })
    if (member?.role !== DojoRole.STUDENT)
      throw new NotFoundException('Alumno no está en esta escuela')
    const [assigned, defaultPlan] = await Promise.all([
      this.prisma.studentFee.findUnique({
        where: { userId_dojoId: { userId: studentId, dojoId } },
        include: { plan: true, agreement: true },
      }),
      this.prisma.feePlan.findFirst({ where: { dojoId, isDefault: true } }),
    ])
    const plan = assigned?.plan ?? defaultPlan
    const amount = monthlyAmount(plan?.amountCents ?? null, assigned?.agreement)
    return {
      amount,
      currency: 'CLP',
      studentName: member.user.name,
      dojoName: member.dojo.name,
    }
  }

  private async createSellerPreapproval(
    token: string,
    body: Parameters<MercadoPagoClient['createPreapproval']>[0],
  ) {
    // Never retry without the platform fee: a provider rejection must be visible.
    try {
      return await this.mp.createPreapproval(body, token)
    } catch {
      throw new BadRequestException('No se pudo activar el cobro automático con la comisión de Dojirapp. No se reintentará sin comisión. Usa el pago manual en línea y revisa el estado antes de volver a intentarlo.')
    }
  }

  private async cancelOpenMandates(
    dojoId: string,
    studentId: string,
    token: string,
  ) {
    const open = await this.prisma.feeMandate.findMany({
      where: {
        dojoId,
        studentId,
        status: { in: [FeeMandateStatus.PENDING, FeeMandateStatus.AUTHORIZED] },
      },
    })
    for (const row of open) await this.cancelMandateRow(row, token)
  }

  private async cancelDojoMandates(dojoId: string) {
    const open = await this.prisma.feeMandate.findMany({
      where: {
        dojoId,
        status: { in: [FeeMandateStatus.PENDING, FeeMandateStatus.AUTHORIZED] },
      },
    })
    for (const row of open) await this.cancelMandateRow(row)
  }

  private async cancelMandateRow(mandate: FeeMandate, token?: string) {
    if (mandate.externalId) {
      try {
        await this.mp.cancelPreapproval(
          mandate.externalId,
          token ?? (await this.sellerToken(mandate.dojoId)),
        )
      } catch (error) {
        this.logger.warn(
          `Could not cancel fee mandate ${mandate.id}: ${(error as Error).message}`,
        )
      }
    }
    await this.prisma.feeMandate.update({
      where: { id: mandate.id },
      data: { status: FeeMandateStatus.CANCELLED, nextChargeAt: null },
    })
  }

  private async findSellerAuthorizedPayment(
    dataId: string,
  ): Promise<MpAuthorizedPayment | null> {
    const open = await this.prisma.feeMandate.findMany({
      where: {
        status: { in: [FeeMandateStatus.PENDING, FeeMandateStatus.AUTHORIZED] },
        externalId: { not: null },
      },
      select: { dojoId: true },
      distinct: ['dojoId'],
    })
    for (const { dojoId } of open) {
      try {
        return await this.mp.getAuthorizedPayment(
          dataId,
          await this.sellerToken(dojoId),
        )
      } catch {
        continue
      }
    }
    return null
  }

  private async assertCanPay(
    userId: string,
    studentId: string,
    dojoId: string,
  ) {
    if (!(await this.familyAccess.canPay(userId, studentId, dojoId)))
      throw new ForbiddenException(
        'El pago lo gestiona el adulto responsable de este alumno',
      )
  }

  private async sellerToken(dojoId: string) {
    const account = await this.prisma.dojoPaymentAccount.findUnique({
      where: { dojoId },
    })
    if (!account || !isMarketplaceEnabled()) {
      throw new BadRequestException(
        'Esta escuela todavía no recibe pagos en línea',
      )
    }
    const expiresIn = account.expiresAt.getTime() - Date.now()
    if (expiresIn > REFRESH_BEFORE_MS || !account.refreshToken) {
      if (expiresIn <= 0)
        throw new BadRequestException(
          'La escuela debe volver a conectar Mercado Pago',
        )
      return decryptSecret(account.accessToken)
    }
    try {
      const token = await this.mp.refreshOAuthToken(
        decryptSecret(account.refreshToken),
      )
      await this.prisma.dojoPaymentAccount.update({
        where: { dojoId },
        data: {
          accessToken: encryptSecret(token.access_token),
          refreshToken: token.refresh_token
            ? encryptSecret(token.refresh_token)
            : account.refreshToken,
          expiresAt: new Date(Date.now() + token.expires_in * 1000),
        },
      })
      return token.access_token
    } catch (error) {
      if (expiresIn <= 0)
        throw new BadRequestException(
          'La escuela debe volver a conectar Mercado Pago',
        )
      this.logger.warn(
        `Mercado Pago token refresh failed for ${dojoId}: ${(error as Error).message}`,
      )
      return decryptSecret(account.accessToken)
    }
  }
}
