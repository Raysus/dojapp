import { ForbiddenException } from '@nestjs/common';
import { Prisma, SchoolFunctionKind } from '@prisma/client';
import { guardianManaged } from '../authorization/student-access';
import { nowInChile } from '../schedule/schedule.util';

export const FUNCTION_AGREEMENT_VERSION = '2026-09-30';
export function activeFunctionWhere(
  userId: string,
  dojoId?: string,
  kinds?: SchoolFunctionKind[],
  day = nowInChile().date,
): Prisma.SchoolFunctionGrantWhereInput {
  return {
    userId,
    ...(dojoId ? { dojoId } : {}),
    ...(kinds ? { kind: { in: kinds } } : {}),
    revokedAt: null,
    startDate: { lte: new Date(day) },
    OR: [{ endDate: null }, { endDate: { gte: new Date(day) } }],
  };
}
export async function assertFunctionAccount(
  db: Prisma.TransactionClient,
  userId: string,
  agreement = true,
) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      birthDate: true,
      accessMode: true,
      emailVerifiedAt: true,
      processorAgreementAcceptedAt: true,
      processorAgreementVersion: true,
    },
  });
  if (!user?.birthDate || !user.emailVerifiedAt || guardianManaged(user))
    throw new ForbiddenException(
      'Las funciones de gestión requieren una cuenta adulta independiente con correo verificado.',
    );
  if (
    agreement &&
    (!user.processorAgreementAcceptedAt ||
      user.processorAgreementVersion !== FUNCTION_AGREEMENT_VERSION)
  )
    throw new ForbiddenException({
      code: 'PROCESSOR_AGREEMENT_REQUIRED',
      message:
        'Revisa y acepta el acuerdo de tu escuela antes de utilizar esta función.',
    });
  return user;
}
export async function assertFunctionAccess(
  db: Prisma.TransactionClient,
  dojoId: string,
  actorId: string,
  kinds: SchoolFunctionKind[],
  tournamentId?: string,
  tatami?: string | null,
) {
  await assertFunctionAccount(db, actorId);
  const grants = await db.schoolFunctionGrant.findMany({
    where: {
      ...activeFunctionWhere(actorId, dojoId, kinds),
      ...(tournamentId ? { tournamentId } : { tournamentId: null }),
    },
  });
  const grant = grants.find(
    (row) =>
      row.kind !== 'TOURNAMENT_JUDGE' ||
      (!!tournamentId && (!row.tatami || row.tatami === tatami)),
  );
  if (!grant)
    throw new ForbiddenException(
      'No tienes una función vigente para esta operación.',
    );
  return grant;
}
export async function assertReportAccess(
  db: Prisma.TransactionClient,
  dojoId: string,
  actorId: string,
) {
  const member = await db.dojoMembership.findUnique({
    where: { userId_dojoId: { userId: actorId, dojoId } },
    select: { role: true },
  });
  if (member && ['PROFESSOR', 'INSTRUCTOR'].includes(member.role)) return;
  await assertFunctionAccess(db, dojoId, actorId, ['COORDINATOR', 'AUDITOR']);
}
export async function assertCalendarAccess(
  db: Prisma.TransactionClient,
  dojoId: string,
  actorId: string,
) {
  const member = await db.dojoMembership.findUnique({
    where: { userId_dojoId: { userId: actorId, dojoId } },
    select: { role: true },
  });
  if (member && ['PROFESSOR', 'INSTRUCTOR'].includes(member.role)) return;
  await assertFunctionAccess(db, dojoId, actorId, ['COORDINATOR']);
}

/** Existing teaching memberships only; this does not grant teaching through a supplemental profile. */
export async function assertTeachingAccess(
  db: Prisma.TransactionClient,
  dojoId: string,
  actorId: string,
) {
  const member = await db.dojoMembership.findUnique({
    where: { userId_dojoId: { dojoId, userId: actorId } },
    select: { role: true },
  });
  if (!member || !['PROFESSOR', 'INSTRUCTOR'].includes(member.role))
    throw new ForbiddenException(
      'Esta tarea requiere la membresía docente vigente de la escuela.',
    );
}
export async function assertJudgeAccess(
  db: Prisma.TransactionClient,
  dojoId: string,
  actorId: string,
  tournamentId: string,
  tatami: string | null,
) {
  const member = await db.dojoMembership.findUnique({
    where: { userId_dojoId: { dojoId, userId: actorId } },
    select: { role: true },
  });
  if (member && ['PROFESSOR', 'INSTRUCTOR'].includes(member.role)) return;
  await assertFunctionAccess(
    db,
    dojoId,
    actorId,
    ['TOURNAMENT_JUDGE'],
    tournamentId,
    tatami,
  );
}
