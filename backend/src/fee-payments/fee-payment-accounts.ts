import {
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  MercadoPagoClient,
  isMarketplaceEnabled,
} from '../billing/mercadopago.client';
import { encryptSecret } from '../auth/mfa.service';
import { MailService } from '../mail/mail.service';
import { adminAlertEmail, paymentAccountEmail } from '../mail/mail.templates';
import { AuditService } from '../audit/audit.service';
import { createOAuthState, readOAuthState } from './oauth-state';
import {
  appUrl,
  readMarketplaceFeePercent,
  oauthRedirectUri,
  MFA_REQUIRED_FOR_PAYMENTS,
} from './fee-payment-settings';
const AUTH_URL = 'https://auth.mercadopago.cl/authorization';
type AccountChange = 'connected' | 'changed' | 'disconnected';

/** Owns account linking and notices; charging remains in FeePaymentsService. */
export class FeePaymentAccounts {
  private readonly logger = new Logger(FeePaymentAccounts.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly mp: MercadoPagoClient,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly cancelMandates: (dojoId: string) => Promise<void>,
  ) {}
  async account(dojoId: string) {
    const [account, feePercent] = await Promise.all([
      this.prisma.dojoPaymentAccount.findUnique({
        where: { dojoId },
        select: { nickname: true, createdAt: true },
      }),
      readMarketplaceFeePercent(this.prisma),
    ]);
    return {
      enabled: isMarketplaceEnabled(),
      feePercent,
      account: account
        ? { nickname: account.nickname, connectedAt: account.createdAt }
        : null,
    };
  }

  async connectUrl(dojoId: string, userId: string) {
    const clientId = process.env.MP_CLIENT_ID?.trim();
    if (!clientId || !isMarketplaceEnabled()) {
      throw new BadRequestException(
        'El cobro en línea todavía no está disponible.',
      );
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { mfaEnabledAt: true },
    });
    if (!user?.mfaEnabledAt)
      throw new ForbiddenException(MFA_REQUIRED_FOR_PAYMENTS);
    const query = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      platform_id: 'mp',
      state: createOAuthState({ dojoId, userId }),
      redirect_uri: oauthRedirectUri(),
    });
    return { url: `${AUTH_URL}?${query.toString()}` };
  }

  /** Mercado Pago sends the sensei back here after they accept. Returns where to send the browser. */
  async finishConnect(code: string | undefined, state: string | undefined) {
    const data = readOAuthState(state);
    if (!data) return `${appUrl()}/?mp=error`;
    const back = `${appUrl()}/dojos/${data.dojoId}/mensualidades`;
    if (!code) return `${back}?mp=cancelado`;

    const [member, current] = await Promise.all([
      this.prisma.dojoMembership.findUnique({
        where: { userId_dojoId: { userId: data.userId, dojoId: data.dojoId } },
        select: { role: true },
      }),
      this.prisma.dojoPaymentAccount.findUnique({
        where: { dojoId: data.dojoId },
        select: { externalUserId: true, updatedAt: true },
      }),
    ]);
    if (member?.role !== DojoRole.PROFESSOR) return `${back}?mp=error`;
    // A state works once: any change to the account after it was issued voids it.
    if (current && current.updatedAt.getTime() >= data.issuedAt)
      return `${back}?mp=error`;

    try {
      const token = await this.mp.exchangeOAuthCode(code, oauthRedirectUri());
      const me = await this.mp.getAccount(token.access_token).catch(() => null);
      const fields = {
        externalUserId: String(token.user_id),
        nickname: me?.nickname ?? null,
        accessToken: encryptSecret(token.access_token),
        refreshToken: token.refresh_token
          ? encryptSecret(token.refresh_token)
          : null,
        expiresAt: new Date(Date.now() + token.expires_in * 1000),
        connectedById: data.userId,
      };
      await this.prisma.dojoPaymentAccount.upsert({
        where: { dojoId: data.dojoId },
        update: fields,
        create: { dojoId: data.dojoId, ...fields },
      });
      const change = !current
        ? 'connected'
        : current.externalUserId !== fields.externalUserId
          ? 'changed'
          : null;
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
        });
        await this.notifyAccountChange(
          data.dojoId,
          data.userId,
          change,
          fields.nickname,
        );
      }
      return `${back}?mp=conectado`;
    } catch (error) {
      this.logger.warn(
        `Mercado Pago connect failed for ${data.dojoId}: ${(error as Error).message}`,
      );
      return `${back}?mp=error`;
    }
  }

  async disconnect(dojoId: string, userId: string) {
    const current = await this.prisma.dojoPaymentAccount.findUnique({
      where: { dojoId },
      select: { nickname: true },
    });
    if (current) {
      await this.cancelMandates(dojoId);
      await this.prisma.dojoPaymentAccount.deleteMany({ where: { dojoId } });
      this.audit.record({
        dojoId,
        actorId: userId,
        action: 'payments.disconnect',
        entity: 'payment_account',
        summary: 'Desconectó Mercado Pago',
      });
      await this.notifyAccountChange(
        dojoId,
        userId,
        'disconnected',
        current.nickname,
      );
    }
    return this.account(dojoId);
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
      ]);
      const schoolName = dojo?.name ?? 'tu escuela';
      const byName = by?.name || by?.email || 'Un profesor';
      const link = `${appUrl()}/dojos/${dojoId}/mensualidades`;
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
      );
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
        );
      }
      await Promise.all(messages.map((message) => this.mail.send(message)));
    } catch (error) {
      this.logger.warn(
        `Payment account notice failed for ${dojoId}: ${(error as Error).message}`,
      );
    }
  }
}
