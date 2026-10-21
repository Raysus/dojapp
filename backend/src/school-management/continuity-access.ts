import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { guardianManaged, isMinor } from '../authorization/student-access';
import { nowInChile } from '../schedule/schedule.util';
export function validDay(value: string, future = false) {
  const d = new Date(value);
  if (
    !/^20\d{2}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(d.getTime()) ||
    d.toISOString().slice(0, 10) !== value ||
    (future && value < nowInChile().date)
  )
    throw new BadRequestException('Revisa la fecha');
  return d;
}
export async function staffAccess(
  tx: Prisma.TransactionClient,
  dojoId: string,
  actorId: string,
  professor = false,
) {
  await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId"=${actorId} FOR SHARE`;
  const m = await tx.dojoMembership.findUnique({
    where: { userId_dojoId: { dojoId, userId: actorId } },
  });
  if (
    !m ||
    !(professor ? ['PROFESSOR'] : ['PROFESSOR', 'INSTRUCTOR']).includes(m.role)
  )
    throw new ForbiddenException(
      'No tienes acceso a esta operación en la escuela',
    );
  return m;
}
export async function studentAccess(
  tx: Prisma.TransactionClient,
  dojoId: string,
  studentId: string,
  actorId: string,
  write = false,
) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" IN (${studentId},${actorId}) ORDER BY "id" FOR SHARE`;
  await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId"=${studentId} FOR SHARE`;
  const member = await tx.dojoMembership.findUnique({
    where: { userId_dojoId: { dojoId, userId: studentId } },
  });
  if (member?.role !== 'STUDENT')
    throw new ForbiddenException('El alumno ya no pertenece a esta escuela');
  const actor = await tx.user.findUnique({
    where: { id: actorId },
    select: { birthDate: true, accessMode: true },
  });
  if (!actor)
    throw new ForbiddenException(
      'La cuenta del solicitante ya no está disponible',
    );
  if (actorId === studentId) {
    if (write && guardianManaged(actor))
      throw new ForbiddenException(
        'Esta gestión corresponde al apoderado adulto',
      );
    return;
  }
  await tx.$queryRaw`SELECT "id" FROM "GuardianLink" WHERE "dojoId"=${dojoId} AND "studentId"=${studentId} AND "guardianId"=${actorId} FOR SHARE`;
  const link = await tx.guardianLink.findUnique({
    where: {
      guardianId_studentId_dojoId: { dojoId, studentId, guardianId: actorId },
    },
  });
  if (!link || isMinor(actor.birthDate))
    throw new ForbiddenException('No eres apoderado autorizado de este alumno');
}
export async function schoolLock(tx: Prisma.TransactionClient, dojoId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
}
export function continuityAudit(
  tx: Prisma.TransactionClient,
  dojoId: string,
  actorId: string,
  entity: string,
  entityId: string,
  action: string,
  summary: string,
) {
  return tx.auditEvent.create({
    data: { dojoId, actorId, entity, entityId, action, summary },
  });
}
