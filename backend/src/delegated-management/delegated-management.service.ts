import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ScopedAccessService,
  AcademicPermission,
} from '../authorization/scoped-access.service';
import { assertFunctionAccount } from '../school-functions/function-access';
import { nowInChile } from '../schedule/schedule.util';
@Injectable()
export class DelegatedManagementService {
  constructor(
    private prisma: PrismaService,
    private access: ScopedAccessService,
  ) {}
  private run<T>(
    a: string,
    d: string,
    p: AcademicPermission,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${d} FOR NO KEY UPDATE`;
      await this.access.assertAcademic(a, d, p, tx);
      return work(tx);
    });
  }
  async finance(a: string, d: string, month: string, cursor?: string) {
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))
      throw new BadRequestException('Mes inválido');
    const start = new Date(month + '-01T00:00:00Z'),
      end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
    return this.run(a, d, 'finance.read', async (tx) => {
      const where = { dojoId: d, occurredOn: { gte: start, lt: end } };
      const items = await tx.ledgerEntry.findMany({
        where,
        orderBy: { id: 'asc' },
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        take: 101,
        select: {
          id: true,
          kind: true,
          status: true,
          category: true,
          title: true,
          amountCents: true,
          currency: true,
          occurredOn: true,
          dueOn: true,
          paidOn: true,
          student: { select: { id: true, name: true } },
        },
      });
      return {
        items: items.slice(0, 100),
        next: items.length > 100 ? items[99].id : null,
        month,
      };
    });
  }
  roster(a: string, d: string, cursor?: string) {
    return this.run(a, d, 'users.read', async (tx) => {
      const rows = await tx.dojoMembership.findMany({
        where: { dojoId: d, ...(cursor ? { userId: { gt: cursor } } : {}) },
        orderBy: { userId: 'asc' },
        take: 101,
        select: {
          role: true,
          userId: true,
          user: { select: { id: true, name: true, email: true } },
        },
      });
      return {
        items: rows.slice(0, 100),
        next: rows.length > 100 ? rows[99].userId : null,
      };
    });
  }
  documents(a: string, d: string, cursor?: string) {
    return this.run(a, d, 'documents.read', async (tx) => {
      const rows = await tx.studentDocument.findMany({
        where: {
          dojoId: d,
          withdrawnAt: null,
          ...(cursor ? { id: { gt: cursor } } : {}),
        },
        orderBy: { id: 'asc' },
        take: 101,
        select: {
          id: true,
          name: true,
          mime: true,
          size: true,
          status: true,
          updatedAt: true,
          validUntil: true,
          studentId: true,
          student: { select: { name: true } },
        },
      });
      return {
        items: rows.slice(0, 100),
        next: rows.length > 100 ? rows[99].id : null,
      };
    });
  }
  team(a: string, d: string) {
    return this.run(a, d, 'team.read', (tx) =>
      tx.dojoMembership.findMany({
        where: { dojoId: d, role: { in: ['PROFESSOR', 'INSTRUCTOR'] } },
        select: {
          role: true,
          user: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
    );
  }
  async instructor(a: string, d: string, email: string, remove = false) {
    return this.run(a, d, 'team.write', async (tx) => {
      const person = await tx.user.findUnique({
        where: { email: email.trim().toLowerCase() },
        select: { id: true, role: true, accessMode: true, email: true },
      });
      if (
        !person ||
        person.role !== 'PROFESSOR' ||
        person.id === a ||
        person.accessMode === 'MANAGED' ||
        /@demo\.|^demo\./i.test(person.email)
      )
        throw new BadRequestException(
          'Selecciona una cuenta docente real existente, distinta de la tuya',
        );
      const where = { userId_dojoId: { userId: person.id, dojoId: d } };
      const member = await tx.dojoMembership.findUnique({ where });
      if (remove) {
        if (member?.role !== 'INSTRUCTOR')
          throw new NotFoundException('Solo se puede retirar a un instructor');
        if (
          await tx.classResourcePlan.count({
            where: {
              dojoId: d,
              instructorId: person.id,
              endDate: { gte: new Date(nowInChile().date) },
              OR: [
                { cancelledFrom: null },
                { cancelledFrom: { gt: new Date(nowInChile().date) } },
              ],
            },
          })
        )
          throw new ConflictException(
            'Reasigna las clases vigentes antes de retirar al instructor',
          );
        await tx.dojoMembership.delete({ where });
      } else {
        await assertFunctionAccount(tx, person.id, false);
        if (member)
          throw new ConflictException('La persona ya pertenece al dojo');
        await tx.dojoMembership.create({
          data: { userId: person.id, dojoId: d, role: 'INSTRUCTOR' },
        });
      }
      await tx.auditEvent.create({
        data: {
          dojoId: d,
          actorId: a,
          action: remove ? 'team.remove' : 'team.add',
          entity: 'membership',
          entityId: person.id,
          summary: remove
            ? 'Instructor retirado mediante permiso delegado'
            : 'Instructor existente agregado mediante permiso delegado',
        },
      });
      return { ok: true };
    });
  }
}
