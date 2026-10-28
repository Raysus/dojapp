import { isMarketplaceEnabled } from '../billing/mercadopago.client';
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { isMinor } from '../authorization/student-access';
import { FamilyAgreementDto, FamilyPaymentDto } from './family-operations.dto';
@Injectable()
export class FamilyPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}
  async families(dojoId: string, actorId: string) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const links = await this.prisma.guardianLink.findMany({
      where: { dojoId, paymentResponsible: true },
      select: { guardian: { select: { id: true, name: true } } },
    });
    return [
      ...new Map(links.map((l) => [l.guardian.id, l.guardian])).values(),
    ].sort((a, b) => a.name.localeCompare(b.name));
  }
  async summary(
    dojoId: string,
    guardianId: string,
    actorId: string,
    staff = false,
  ) {
    if (staff) await this.authz.assertProfessorInDojo(actorId, dojoId);
    else if (actorId !== guardianId)
      throw new BadRequestException('Familia no disponible');
    const links = await this.prisma.guardianLink.findMany({
      where: {
        dojoId,
        guardianId,
        ...(staff ? { paymentResponsible: true } : {}),
      },
      include: {
        student: { select: { id: true, name: true } },
        guardian: { select: { birthDate: true } },
      },
    });
    const online =
      isMarketplaceEnabled() &&
      !!(await this.prisma.dojoPaymentAccount.count({ where: { dojoId } }));
    const children: Array<{
      id: string;
      name: string;
      paymentResponsible: boolean;
      balance: number;
      charges: unknown[];
    }> = [];
    for (const link of links) {
      if (isMinor(link.guardian.birthDate)) continue;
      const member = await this.prisma.dojoMembership.findUnique({
        where: { userId_dojoId: { userId: link.studentId, dojoId } },
      });
      if (member?.role !== 'STUDENT') continue;
      const charges = await this.prisma.ledgerEntry.findMany({
        where: {
          dojoId,
          studentId: link.studentId,
          kind: 'INCOME',
          parentChargeId: null,
          status: { not: 'CANCELLED' },
        },
        include: {
          paymentParts: { select: { amountCents: true } },
          bankAllocations: {
            select: { amountCents: true, line: true, createdAt: true },
          },
          adjustmentHistory: {
            select: {
              kind: true,
              amountCents: true,
              reason: true,
              createdAt: true,
            },
          },
          checkouts: {
            where: { testMode: false, reconciledAt: null },
            select: {
              id: true,
              groupId: true,
              payerId: true,
              status: true,
              paymentStatus: true,
              checkoutUrl: true,
            },
          },
        },
        orderBy: [{ dueOn: 'asc' }, { createdAt: 'desc' }],
      });
      const mandate = await this.prisma.feeMandate.count({
        where: {
          dojoId,
          studentId: link.studentId,
          status: { in: ['PENDING', 'AUTHORIZED'] },
        },
      });
      children.push({
        ...link.student,
        paymentResponsible: link.paymentResponsible,
        balance: charges
          .filter((c) => c.status === 'PENDING')
          .reduce((s, c) => s + c.amountCents, 0),
        charges: charges.map((c) => ({
          id: c.id,
          title: c.title,
          period: c.period,
          status: c.status,
          dueOn: c.dueOn,
          amountCents: c.amountCents,
          paidCents:
            c.paymentParts.reduce((s, p) => s + p.amountCents, 0) +
            (c.status === 'PAID' ? c.amountCents : 0),
          discountCents: c.adjustmentHistory
            .filter((a) => a.kind === 'DISCOUNT')
            .reduce((s, a) => s + a.amountCents, 0),
          history: [
            ...c.adjustmentHistory,
            ...(c.bankAllocations ?? []).map((b) => ({
              kind: 'PAYMENT' as const,
              amountCents: b.amountCents,
              reason: 'Abono bancario conciliado · fila ' + b.line,
              createdAt: b.createdAt,
            })),
          ].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
          canPayOnline:
            online &&
            link.paymentResponsible &&
            !c.checkouts.length &&
            !(c.period && mandate) &&
            c.status === 'PENDING' &&
            c.amountCents > 0,
          openCheckout: link.paymentResponsible
            ? (c.checkouts
                .filter(
                  (q) =>
                    q.payerId === guardianId &&
                    q.status === 'PENDING' &&
                    q.checkoutUrl &&
                    !['requires_review', 'completed_requires_review'].includes(
                      q.paymentStatus ?? '',
                    ),
                )
                .map((q) => ({
                  id: q.groupId ?? q.id,
                  url: q.checkoutUrl!,
                }))[0] ?? null)
            : null,
          canAdjust:
            !c.checkouts.length &&
            !(c.period && mandate) &&
            c.status === 'PENDING',
        })),
      });
    }
    return { children, balance: children.reduce((s, c) => s + c.balance, 0) };
  }
  async register(
    dojoId: string,
    guardianId: string,
    actorId: string,
    dto: FamilyPaymentDto,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    if (!dto.reason.trim() || (dto.kind === 'PAYMENT' && !dto.method))
      throw new BadRequestException('Indica el motivo y el medio de pago');
    if (new Set(dto.items.map((i) => i.entryId)).size !== dto.items.length)
      throw new BadRequestException('Hay cobros repetidos');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      const prior = await tx.familyLedgerAdjustment.findMany({
        where: { requestId: dto.requestId },
        include: { entry: { select: { dojoId: true } } },
      });
      const reason = `${dto.kind === 'PAYMENT' ? (dto.method === 'CASH' ? 'Efectivo' : 'Transferencia') + ' · ' : ''}${dto.reason.trim()}`;
      if (prior.length) {
        if (
          prior.length !== dto.items.length ||
          prior.some(
            (p) =>
              p.actorId !== actorId ||
              p.guardianId !== guardianId ||
              p.entry.dojoId !== dojoId ||
              p.kind !== dto.kind ||
              p.reason !== reason ||
              !dto.items.some(
                (i) =>
                  i.entryId === p.entryId && i.amountCents === p.amountCents,
              ),
          )
        )
          throw new ConflictException(
            'Este envío ya se usó para otra operación',
          );
        return { received: true };
      }
      const dojo = await tx.dojo.findUniqueOrThrow({
        where: { id: dojoId },
        select: { organizationId: true },
      });
      for (const item of [...dto.items].sort((a, b) =>
        a.entryId.localeCompare(b.entryId),
      )) {
        await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id"=${item.entryId} FOR UPDATE`;
        const entry = await tx.ledgerEntry.findFirst({
          where: { id: item.entryId, dojoId },
        });
        if (
          !entry ||
          !entry.studentId ||
          entry.kind !== 'INCOME' ||
          entry.status !== 'PENDING' ||
          entry.currency !== 'CLP' ||
          entry.parentChargeId
        )
          throw new BadRequestException('El cobro no está disponible');
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${entry.studentId} FOR UPDATE`;
        await tx.$queryRaw`SELECT "id" FROM "GuardianLink" WHERE "dojoId"=${dojoId} AND "studentId"=${entry.studentId} AND "guardianId"=${guardianId} FOR UPDATE`;
        const link = await tx.guardianLink.findUnique({
          where: {
            guardianId_studentId_dojoId: {
              guardianId,
              studentId: entry.studentId,
              dojoId,
            },
          },
          include: { guardian: { select: { birthDate: true } } },
        });
        const member = await tx.dojoMembership.findUnique({
          where: { userId_dojoId: { userId: entry.studentId, dojoId } },
        });
        if (
          !link?.paymentResponsible ||
          isMinor(link.guardian.birthDate) ||
          member?.role !== 'STUDENT'
        )
          throw new BadRequestException(
            'Revisa el responsable de pagos de esta familia',
          );
        if (
          entry.amountCents !== item.expectedAmountCents ||
          item.amountCents > entry.amountCents
        )
          throw new ConflictException(
            'El saldo cambió. Actualiza antes de guardar.',
          );
        if (
          await tx.feeCheckout.count({
            where: { entryId: entry.id, testMode: false, reconciledAt: null },
          })
        )
          throw new BadRequestException(
            'Este cobro tiene intentos en línea. Concilia su resultado antes de registrar ajustes.',
          );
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
            'Cancela primero el cobro automático de este alumno',
          );
        const paid = dto.kind === 'PAYMENT';
        const full = item.amountCents === entry.amountCents;
        let paymentEntryId: string | null = null;
        const day = new Date(
          new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Santiago',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date()) + 'T00:00:00Z',
        );
        if (paid && !full) {
          const part = await tx.ledgerEntry.create({
            data: {
              kind: 'INCOME',
              status: 'PAID',
              category: entry.category,
              title: `Abono · ${entry.title}`.slice(0, 200),
              note: reason,
              amountCents: item.amountCents,
              currency: 'CLP',
              occurredOn: day,
              paidOn: day,
              dojoId,
              organizationId: dojo.organizationId,
              studentId: entry.studentId,
              createdById: actorId,
              parentChargeId: entry.id,
            },
          });
          paymentEntryId = part.id;
        } else if (paid) paymentEntryId = entry.id;
        await tx.ledgerEntry.update({
          where: { id: entry.id },
          data: {
            amountCents:
              paid && full
                ? entry.amountCents
                : entry.amountCents - item.amountCents,
            status: full ? 'PAID' : 'PENDING',
            paidOn: full ? day : null,
            ...(paid && full ? { occurredOn: day } : {}),
          },
        });
        await tx.familyLedgerAdjustment.create({
          data: {
            requestId: dto.requestId,
            entryId: entry.id,
            guardianId,
            actorId,
            kind: dto.kind,
            amountCents: item.amountCents,
            reason,
            paymentEntryId,
          },
        });
      }
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'FAMILY_PAYMENTS',
          entityId: guardianId,
          action: dto.kind === 'PAYMENT' ? 'family.payment' : 'family.discount',
          summary:
            `${dto.items.length} cobros · ${dto.items.reduce((s, i) => s + i.amountCents, 0)} CLP · ${reason}`.slice(
              0,
              400,
            ),
        },
      });
      return { received: true };
    });
  }
  async agreement(
    dojoId: string,
    guardianId: string,
    actorId: string,
    dto: FamilyAgreementDto,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    if (!Object.prototype.hasOwnProperty.call(dto, 'agreementId'))
      throw new BadRequestException('Elige un convenio o indica sin convenio');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      if (
        dto.agreementId &&
        !(await tx.feeAgreement.findFirst({
          where: { id: dto.agreementId, dojoId },
        }))
      )
        throw new BadRequestException('Convenio no disponible');
      const links = await tx.guardianLink.findMany({
        where: { dojoId, guardianId, paymentResponsible: true },
        include: { guardian: { select: { birthDate: true } } },
      });
      let count = 0;
      for (const l of links) {
        if (isMinor(l.guardian.birthDate)) continue;
        const member = await tx.dojoMembership.findUnique({
          where: { userId_dojoId: { userId: l.studentId, dojoId } },
        });
        if (member?.role !== 'STUDENT') continue;
        if (
          await tx.feeMandate.count({
            where: {
              dojoId,
              studentId: l.studentId,
              status: { in: ['PENDING', 'AUTHORIZED'] },
            },
          })
        )
          throw new BadRequestException(
            'Hay cobros automáticos activos. Cancélalos antes de cambiar el convenio.',
          );
        await tx.studentFee.upsert({
          where: { userId_dojoId: { userId: l.studentId, dojoId } },
          create: {
            userId: l.studentId,
            dojoId,
            agreementId: dto.agreementId ?? null,
          },
          update: { agreementId: dto.agreementId ?? null },
        });
        count++;
      }
      if (!count)
        throw new BadRequestException(
          'No hay alumnos con este responsable de pagos',
        );
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'FAMILY_PAYMENTS',
          entityId: guardianId,
          action: 'family.agreement',
          summary: `Convenio familiar actualizado para ${count} alumnos. Solo cobros futuros.`,
        },
      });
      return { count };
    });
  }
}
