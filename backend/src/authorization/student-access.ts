import { ForbiddenException } from '@nestjs/common';
import { Prisma, StudentAccessMode } from '@prisma/client';
import { nowInChile } from '../schedule/schedule.util';
import { REQUIRED_CONSENTS } from '../consents/consents.catalog';
import { currentForUser } from '../consents/consents.util';

type Db = Prisma.TransactionClient;
export const managedEmail = (id: string) =>
  `profile+${id}@managed.dojirapp.invalid`;
export const isManagedEmail = (email?: string | null) =>
  Boolean(email?.endsWith('@managed.dojirapp.invalid'));
export function isMinor(birthDate?: Date | null) {
  if (!birthDate) return false;
  const today = nowInChile().date;
  const born = birthDate.toISOString().slice(0, 10);
  const age =
    Number(today.slice(0, 4)) -
    Number(born.slice(0, 4)) -
    (today.slice(5) < born.slice(5) ? 1 : 0);
  return age < 18;
}
export const guardianManaged = (user: {
  birthDate?: Date | null;
  accessMode?: StudentAccessMode;
}) =>
  user.accessMode === 'MANAGED' ||
  user.accessMode === 'SHARED' ||
  isMinor(user.birthDate);

/** Always checks the current version; old authorizations are never silently converted. */
export async function participationState(
  db: Db,
  dojoId: string,
  studentId: string,
) {
  const records = await db.consentRecord.findMany({
    where: { dojoId, userId: studentId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const current = currentForUser(studentId, records);
  const required = current.filter((c) => REQUIRED_CONSENTS.includes(c.kind));
  return required.every((c) => c.state === 'GRANTED')
    ? 'ACTIVE'
    : required.some((c) => c.state === 'DENIED')
      ? 'SUSPENDED'
      : 'PENDING_CONSENTS';
}
export async function assertParticipation(
  db: Db,
  dojoId: string,
  ids: string[],
) {
  for (const studentId of [...new Set(ids)].sort()) {
    // Serialize with consent withdrawal when called inside a transaction.
    const memberships = await db.$queryRaw<
      Array<{ id: string }>
    >`SELECT "id" FROM "DojoMembership" WHERE "dojoId" = ${dojoId} AND "userId" = ${studentId} AND "role" = 'STUDENT' FOR UPDATE`;
    if (!memberships.length)
      throw new ForbiddenException('El alumno ya no pertenece a esta escuela');
    if ((await participationState(db, dojoId, studentId)) !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'CONSENTS_REQUIRED',
        message:
          'El alumno necesita aceptar las autorizaciones vigentes de participación y lesiones antes de participar.',
      });
    }
  }
}
