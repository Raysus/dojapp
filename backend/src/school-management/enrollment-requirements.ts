import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { nowInChile } from '../schedule/schedule.util';
export async function assertRequiredDocuments(
  tx: Prisma.TransactionClient,
  dojoId: string,
  enrollmentId: string,
) {
  const requirements = await tx.enrollmentRequirement.findMany({
    where: { dojoId, archivedAt: null, required: true },
  });
  for (const requirement of requirements) {
    const doc = await tx.enrollmentDocument.findFirst({
      where: {
        enrollmentId,
        requirementId: requirement.id,
        withdrawnAt: null,
        status: 'ACCEPTED',
        OR: requirement.expiryRequired
          ? [{ validUntil: { gte: new Date(nowInChile().date) } }]
          : [
              { validUntil: null },
              { validUntil: { gte: new Date(nowInChile().date) } },
            ],
      },
      select: { id: true },
    });
    if (!doc)
      throw new ConflictException(
        `Falta un documento aceptado y vigente: ${requirement.title}`,
      );
  }
}
