import type { PrismaService } from '../prisma/prisma.service';

/** The account belongs to the person: a school edits its shared fields only while it is their only school. */
export async function inAnotherSchool(
  prisma: PrismaService,
  userId: string,
  dojoId: string,
) {
  return (
    (await prisma.dojoMembership.count({
      where: { userId, dojoId: { not: dojoId } },
    })) > 0
  );
}
