import { TUU_AVAILABLE, TUU_PAUSED_MESSAGE } from './tuu.availability';
import {
  BadRequestException,
  ServiceUnavailableException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DojoRole,
  LedgerKind,
  LedgerStatus,
  FeePaymentProvider,
  PaymentStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FamilyAccessService } from '../authorization/family-access.service';
import { decryptSecret, encryptSecret } from '../auth/mfa.service';
import { AuditService } from '../audit/audit.service';
import { parseDay, todayKey } from '../finance/finance.util';
import { TuuClient, verifyTuuSignature, type TuuFields } from './tuu.client';
import { MailService } from '../mail/mail.service';
import { TuuAccountDto } from './tuu.dto';

function appUrl() {
  return (process.env.APP_PUBLIC_URL?.trim() || 'https://dojirapp.cl').replace(
    /\/+$/,
    '',
  );
}
function apiUrl() {
  return (process.env.API_PUBLIC_URL?.trim() || `${appUrl()}/api`).replace(
    /\/+$/,
    '',
  );
}

@Injectable()
export class TuuPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly family: FamilyAccessService,
    private readonly client: TuuClient,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  async account(dojoId: string) {
    const account = await this.prisma.dojoTuuAccount.findUnique({
      where: { dojoId },
      select: {
        accountId: true,
        environment: true,
        enabled: true,
        updatedAt: true,
      },
    });
    return {
      account,
      available: TUU_AVAILABLE,
      unavailableReason: TUU_AVAILABLE ? null : TUU_PAUSED_MESSAGE,
    };
  }

  async attempts(dojoId: string) {
    return this.prisma.feeCheckout.findMany({
      where: { dojoId, provider: FeePaymentProvider.TUU },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        status: true,
        paymentStatus: true,
        amountCents: true,
        testMode: true,
        createdAt: true,
        entry: { select: { title: true } },
        payer: { select: { name: true } },
      },
    });
  }

  async closeSimulation(dojoId: string, checkoutId: string, actorId: string) {
    const result = await this.prisma.feeCheckout.updateMany({
      where: {
        id: checkoutId,
        dojoId,
        provider: FeePaymentProvider.TUU,
        testMode: true,
        status: PaymentStatus.PENDING,
      },
      data: {
        status: PaymentStatus.FAILED,
        paymentStatus: 'simulation_closed',
      },
    });
    if (!result.count)
      throw new BadRequestException(
        'Solo se pueden cerrar simulaciones pendientes.',
      );
    this.audit.record({
      dojoId,
      actorId,
      action: 'payments.tuu.simulation.close',
      entity: 'fee_checkout',
      entityId: checkoutId,
      summary: 'Cerró una simulación pendiente, sin modificar la deuda.',
    });
    return { ok: true };
  }

  async configure(dojoId: string, actorId: string, dto: TuuAccountDto) {
    if (dto.enabled && !TUU_AVAILABLE)
      throw new ServiceUnavailableException(TUU_PAUSED_MESSAGE);
    const [member, user] = await Promise.all([
      this.prisma.dojoMembership.findUnique({
        where: { userId_dojoId: { userId: actorId, dojoId } },
      }),
      this.prisma.user.findUnique({
        where: { id: actorId },
        select: { mfaEnabledAt: true },
      }),
    ]);
    if (member?.role !== DojoRole.PROFESSOR || !user?.mfaEnabledAt)
      throw new ForbiddenException(
        'Solo el profesor con verificación en dos pasos puede configurar Tuu.',
      );
    if (
      dto.environment === 'production' &&
      ['62224230', '26274343'].includes(dto.accountId)
    )
      throw new BadRequestException(
        'Las cuentas públicas de prueba no se pueden activar en producción.',
      );
    if (dto.enabled && !apiUrl().startsWith('https://'))
      throw new BadRequestException(
        'Tuu requiere una URL pública HTTPS para confirmar pagos.',
      );
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR NO KEY UPDATE`;
      const previous = await tx.dojoTuuAccount.findUnique({
        where: { dojoId },
      });
      const changed =
        !previous ||
        previous.accountId !== dto.accountId ||
        previous.environment !== dto.environment;
      if (!dto.secret && changed)
        throw new BadRequestException(
          'Ingresa la clave secreta de esta cuenta y ambiente.',
        );
      const secret = dto.secret ? encryptSecret(dto.secret) : previous!.secret;
      await tx.dojoTuuAccount.upsert({
        where: { dojoId },
        create: {
          dojoId,
          accountId: dto.accountId,
          environment: dto.environment,
          secret,
          enabled: dto.enabled,
          connectedById: actorId,
        },
        update: {
          accountId: dto.accountId,
          environment: dto.environment,
          secret,
          enabled: dto.enabled,
          connectedById: actorId,
        },
      });
    });
    this.audit.record({
      dojoId,
      actorId,
      action: 'payments.tuu.configure',
      entity: 'payment_account',
      summary: `Configuró Tuu (${dto.environment}), cobros ${dto.enabled ? 'habilitados' : 'deshabilitados'}`,
    });
    void this.notifyProfessors(
      dojoId,
      'Cambió la configuración de Tuu',
      `Se guardó la configuración de cobros Tuu (${dto.environment}, ${dto.enabled ? 'habilitados' : 'deshabilitados'}). Revisa la configuración si no reconoces este cambio.`,
    );
    return this.account(dojoId);
  }

  private async notifyProfessors(
    dojoId: string,
    subject: string,
    message: string,
  ) {
    try {
      const professors = await this.prisma.dojoMembership.findMany({
        where: { dojoId, role: DojoRole.PROFESSOR },
        select: { user: { select: { email: true } } },
      });
      const link = `${appUrl()}/dojos/${dojoId}/mensualidades`;
      await Promise.all(
        professors.map(({ user }) =>
          this.mail.send({
            to: user.email,
            subject,
            text: `${message} ${link}`,
            html: `<p>${message}</p><p><a href="${link}">Revisar cobros de la escuela</a></p>`,
          }),
        ),
      );
    } catch {
      /* The audit and persisted payment status remain the source for reconciliation. */
    }
  }

  async startCheckout(entryId: string, payerId: string, phone?: string) {
    if (!TUU_AVAILABLE)
      throw new ServiceUnavailableException(TUU_PAUSED_MESSAGE);
    const entry = await this.prisma.ledgerEntry.findUnique({
      where: { id: entryId },
      include: { dojo: { select: { name: true } } },
    });
    if (!entry?.studentId || entry.kind !== LedgerKind.INCOME)
      throw new NotFoundException('Cobro no encontrado');
    if (!(await this.family.canPay(payerId, entry.studentId, entry.dojoId)))
      throw new ForbiddenException(
        'El pago lo gestiona el adulto responsable de este alumno',
      );
    if (
      entry.currency !== 'CLP' ||
      entry.amountCents < 1 ||
      !Number.isSafeInteger(entry.amountCents)
    )
      throw new BadRequestException(
        'Tuu solo admite montos enteros positivos en pesos chilenos.',
      );
    const payer = await this.prisma.user.findUniqueOrThrow({
      where: { id: payerId },
      select: { name: true, email: true, phone: true },
    });
    const customerPhone = phone || payer.phone?.replace(/[\s()-]/g, '');
    if (!customerPhone || !/^\+?[0-9]{8,15}$/.test(customerPhone))
      throw new BadRequestException(
        'Ingresa un teléfono de contacto válido para Tuu.',
      );

    const reservation = await this.prisma.$transaction(async (tx) => {
      // Consistent order with account configuration, then ledger/callback processing.
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${entry.dojoId} FOR NO KEY UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id" = ${entryId} FOR UPDATE`;
      const current = await tx.ledgerEntry.findUniqueOrThrow({
        where: { id: entryId },
      });
      if (
        current.status !== LedgerStatus.PENDING ||
        current.amountCents !== entry.amountCents
      )
        throw new ConflictException(
          'El cobro cambió o ya está pagado. Actualiza la página.',
        );
      const account = await tx.dojoTuuAccount.findUnique({
        where: { dojoId: entry.dojoId },
      });
      if (!account?.enabled)
        throw new BadRequestException('Esta escuela no tiene Tuu habilitado.');
      if (
        (await tx.feeMandate.count({
          where: {
            dojoId: entry.dojoId,
            studentId: entry.studentId!,
            status: { in: ['PENDING', 'AUTHORIZED'] },
          },
        })) &&
        entry.period &&
        account.environment !== 'sandbox'
      )
        throw new ConflictException(
          'Hay una autorización de cobro automático. Revísala antes de pagar con Tuu.',
        );
      const pending = await tx.feeCheckout.findFirst({
        where: {
          entryId,
          status: PaymentStatus.PENDING,
          testMode: account.environment === 'sandbox',
        },
        orderBy: { createdAt: 'desc' },
      });
      if (pending) {
        if (
          pending.provider === FeePaymentProvider.TUU &&
          pending.payerId === payerId &&
          pending.checkoutUrl
        )
          return { checkout: pending, account, resume: true };
        throw new ConflictException(
          'Ya hay un intento de pago pendiente. Espera la confirmación o solicita a la escuela revisar la referencia antes de repetir el cobro.',
        );
      }
      const checkout = await tx.feeCheckout.create({
        data: {
          entryId,
          dojoId: entry.dojoId,
          payerId,
          amountCents: entry.amountCents,
          feeCents: 0,
          provider: FeePaymentProvider.TUU,
          testMode: account.environment === 'sandbox',
          tuuAccountId: account.accountId,
          tuuSecret: account.secret,
        },
      });
      return { checkout, account, resume: false };
    });
    if (reservation.resume) return { url: reservation.checkout.checkoutUrl! };
    const { checkout, account } = reservation;
    const back = `${appUrl()}/pago-mensualidad?pago=${checkout.id}`;
    const names = (payer.name || 'Cliente Dojirapp').trim().split(/\s+/);
    try {
      const url = await this.client.createPayment(
        account.environment,
        {
          x_account_id: account.accountId,
          x_amount: checkout.amountCents,
          x_currency: 'CLP',
          x_customer_email: payer.email,
          x_customer_first_name: names[0],
          x_customer_last_name: names.slice(1).join(' ') || names[0],
          x_customer_phone: customerPhone,
          x_description: entry.title.slice(0, 250),
          x_reference: checkout.id,
          x_shop_name: entry.dojo.name,
          x_url_callback: `${apiUrl()}/payments/tuu/notifications`,
          x_url_cancel: back,
          x_url_complete: back,
        },
        decryptSecret(account.secret),
      );
      await this.prisma.feeCheckout.updateMany({
        where: { id: checkout.id, status: PaymentStatus.PENDING },
        data: { checkoutUrl: url, paymentStatus: 'pending' },
      });
      return { url };
    } catch (error) {
      // Timeout or invalid response doesn't prove that Tuu didn't create the intent.
      // Keep reservation pending: a callback can still settle it, never blindly retry.
      await this.prisma.feeCheckout.updateMany({
        where: { id: checkout.id, status: PaymentStatus.PENDING },
        data: { paymentStatus: 'requires_review' },
      });
      this.audit.record({
        dojoId: entry.dojoId,
        actorId: payerId,
        action: 'payments.tuu.review',
        entity: 'fee_checkout',
        entityId: checkout.id,
        summary:
          'Tuu no confirmó el enlace; revisar el intento antes de repetir el cobro.',
      });
      void this.notifyProfessors(
        entry.dojoId,
        'Un intento Tuu necesita revisión',
        `No se confirmó el enlace del intento ${checkout.id}. Revisa esta referencia con Tuu antes de repetir el cobro.`,
      );
      throw error;
    }
  }

  async callback(body: unknown) {
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new BadRequestException('Notificación inválida');
    const fields: TuuFields = {};
    const entries = Object.entries(body);
    if (entries.length > 60)
      throw new BadRequestException('Notificación inválida');
    for (const [key, value] of entries) {
      if (!key.startsWith('x_')) continue;
      if (
        key.length > 80 ||
        !['string', 'number'].includes(typeof value) ||
        String(value).length > 4000
      )
        throw new BadRequestException('Notificación inválida');
      fields[key] = value as string | number;
    }
    const reference = fields.x_reference;
    if (typeof reference !== 'string' || !/^[a-f0-9-]{36}$/.test(reference))
      throw new BadRequestException('Referencia inválida');
    const checkout = await this.prisma.feeCheckout.findUnique({
      where: { id: reference },
    });
    if (
      !checkout ||
      checkout.provider !== FeePaymentProvider.TUU ||
      !checkout.tuuSecret
    )
      throw new BadRequestException('Referencia inválida');
    if (!verifyTuuSignature(fields, decryptSecret(checkout.tuuSecret)))
      throw new ForbiddenException('Firma Tuu inválida');
    // A single exact order, account, currency and amount. Never trust browser redirects.
    if (
      String(fields.x_account_id) !== checkout.tuuAccountId ||
      fields.x_currency !== 'CLP' ||
      !/^\d+(\.0+)?$/.test(String(fields.x_amount)) ||
      Number(fields.x_amount) !== checkout.amountCents
    )
      throw new BadRequestException(
        'Los datos no coinciden con el intento de pago',
      );
    const result = fields.x_result;
    if (!['completed', 'failed', 'pending'].includes(String(result)))
      throw new BadRequestException('Resultado Tuu desconocido');
    const status =
      result === 'completed'
        ? PaymentStatus.PAID
        : result === 'failed'
          ? PaymentStatus.FAILED
          : PaymentStatus.PENDING;
    const review = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${checkout.dojoId} FOR NO KEY UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id" = ${checkout.entryId} FOR UPDATE`;
      const current = await tx.feeCheckout.findUniqueOrThrow({
        where: { id: checkout.id },
      });
      // Completed is terminal. Delayed pending/failed callbacks cannot reopen a paid debt.
      if (
        current.status === PaymentStatus.PAID ||
        (current.status === PaymentStatus.FAILED &&
          status !== PaymentStatus.PAID)
      )
        return;
      if (current.paymentStatus === result) return false;
      const entry = await tx.ledgerEntry.findUniqueOrThrow({
        where: { id: checkout.entryId },
      });
      await tx.feeCheckout.update({
        where: { id: checkout.id },
        data: { status, paymentStatus: String(result), callbackAt: new Date() },
      });
      let requiresReview = false;
      let summary = `Tuu ${result}${checkout.testMode ? ' (simulación, sin abono en Caja)' : ''} · referencia ${checkout.id}`;
      if (status === PaymentStatus.PAID && !checkout.testMode) {
        if (
          entry.status === LedgerStatus.PENDING &&
          entry.amountCents === checkout.amountCents &&
          entry.currency === 'CLP'
        ) {
          await tx.ledgerEntry.update({
            where: { id: entry.id },
            data: {
              status: LedgerStatus.PAID,
              paidOn: parseDay(todayKey()),
              note: [entry.note, `Pagada con Tuu · ${checkout.id}`]
                .filter(Boolean)
                .join(' · ')
                .slice(0, 500),
            },
          });
        } else {
          requiresReview = true;
          summary = `REVISAR: llegó un pago Tuu a un cobro ya pagado, cancelado o modificado · ${checkout.id}. Conciliar con Tuu; no se duplicó el ingreso.`;
          await tx.feeCheckout.update({
            where: { id: checkout.id },
            data: { paymentStatus: 'completed_requires_review' },
          });
        }
      }
      if (checkout.payerId)
        await tx.auditEvent.create({
          data: {
            dojoId: checkout.dojoId,
            actorId: checkout.payerId,
            action: 'payments.tuu.callback',
            entity: 'fee_checkout',
            entityId: checkout.id,
            summary,
          },
        });
      return requiresReview;
    });
    if (review)
      void this.notifyProfessors(
        checkout.dojoId,
        'Pago Tuu confirmado para conciliar',
        `El intento ${checkout.id} recibió un pago, pero el cobro ya había cambiado. Revisa el pago y coordina una devolución si corresponde. No se duplicó el ingreso en Caja.`,
      );
    return { ok: true };
  }
}
