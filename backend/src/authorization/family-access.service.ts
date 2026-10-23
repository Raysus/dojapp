import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { StudentAccessMode } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from './authorization.service';
import {
  guardianManaged,
  isManagedEmail,
  isMinor,
  participationState,
} from './student-access';

@Injectable()
export class FamilyAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async assertGuardian(actorId: string, studentId: string, dojoId: string) {
    const link = await this.prisma.guardianLink.findUnique({
      where: {
        guardianId_studentId_dojoId: { guardianId: actorId, studentId, dojoId },
      },
      include: {
        guardian: { select: { id: true, name: true, birthDate: true } },
      },
    });
    if (!link || isMinor(link.guardian.birthDate))
      throw new ForbiddenException(
        'No eres apoderado/a autorizado de este alumno en esta escuela',
      );
    await this.authz.assertStudentInDojo(studentId, dojoId);
    return link;
  }

  async canPay(actorId: string, studentId: string, dojoId: string) {
    await this.authz.assertStudentInDojo(studentId, dojoId);
    const student = await this.prisma.user.findUniqueOrThrow({
      where: { id: studentId },
      select: { birthDate: true, accessMode: true },
    });
    if (actorId === studentId) return !guardianManaged(student);
    const link = await this.assertGuardian(actorId, studentId, dojoId);
    return link.paymentResponsible;
  }

  async canManageMandate(
    actorId: string,
    studentId: string,
    dojoId: string,
    payerId: string,
  ) {
    if (actorId === payerId) {
      if (actorId === studentId) return this.canPay(actorId, studentId, dojoId);
      await this.assertGuardian(actorId, studentId, dojoId);
      return true;
    }
    // An adult responsible may stop a legacy mandate recorded in a minor's account.
    // They cannot cancel a mandate authorized by a different adult.
    if (payerId !== studentId) return false;
    const student = await this.prisma.user.findUniqueOrThrow({
      where: { id: studentId },
      select: { birthDate: true, accessMode: true },
    });
    return (
      guardianManaged(student) &&
      (await this.canPay(actorId, studentId, dojoId))
    );
  }

  async read(dojoId: string, studentId: string, actorId: string) {
    const membership = await this.authz.assertInstructorInDojo(actorId, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);
    const student = await this.prisma.user.findUniqueOrThrow({
      where: { id: studentId },
      select: { accessMode: true, birthDate: true, email: true },
    });
    const guardians = await this.prisma.guardianLink.findMany({
      where: { studentId, dojoId },
      select: {
        guardianId: true,
        paymentResponsible: true,
        guardian: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return {
      ...student,
      canEdit: membership.role === 'PROFESSOR',
      email: isManagedEmail(student.email) ? '' : student.email,
      birthDate: student.birthDate?.toISOString().slice(0, 10) ?? '',
      guardians,
      participation: await participationState(this.prisma, dojoId, studentId),
    };
  }

  async update(
    dojoId: string,
    studentId: string,
    actorId: string,
    dto: {
      accessMode: StudentAccessMode;
      birthDate: string;
      email?: string;
      paymentGuardianId?: string;
    },
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);
    const birthDate = new Date(`${dto.birthDate}T00:00:00Z`);
    if (
      !Number.isFinite(birthDate.getTime()) ||
      birthDate.toISOString().slice(0, 10) !== dto.birthDate ||
      birthDate > new Date()
    )
      throw new BadRequestException('Fecha de nacimiento inválida');
    if (dto.accessMode === 'INDEPENDENT' && isMinor(birthDate))
      throw new BadRequestException(
        'Los menores deben tener acceso gestionado o compartido con su apoderado',
      );
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${studentId} FOR UPDATE`;
      const student = await tx.user.findUniqueOrThrow({
        where: { id: studentId },
      });
      const links = await tx.guardianLink.findMany({
        where: { studentId, dojoId },
        include: { guardian: { select: { birthDate: true } } },
      });
      const managed = guardianManaged({
        birthDate,
        accessMode: dto.accessMode,
      });
      const payer =
        dto.paymentGuardianId ||
        (managed
          ? links.find((link) => link.paymentResponsible)?.guardianId
          : undefined);
      if (
        payer &&
        !links.some(
          (link) =>
            link.guardianId === payer && !isMinor(link.guardian.birthDate),
        )
      )
        throw new BadRequestException(
          'Elige un apoderado adulto vinculado a esta escuela',
        );
      if (
        managed &&
        (!payer ||
          !links.some(
            (link) =>
              link.guardianId === payer && !isMinor(link.guardian.birthDate),
          ))
      )
        throw new BadRequestException(
          'Vincula y elige un apoderado adulto responsable de pagos',
        );
      const email =
        dto.accessMode === 'MANAGED'
          ? student.email
          : dto.email?.trim().toLowerCase() || student.email;
      if (dto.accessMode !== 'MANAGED' && isManagedEmail(email))
        throw new BadRequestException(
          'Indica el correo propio del alumno para habilitar su acceso',
        );
      if (email !== student.email && !isManagedEmail(student.email))
        throw new BadRequestException(
          'El correo de una cuenta con acceso propio solo lo cambia su titular desde Mi cuenta',
        );
      if (
        email !== student.email &&
        (await tx.user.findUnique({ where: { email }, select: { id: true } }))
      )
        throw new ConflictException('Ese correo ya pertenece a otra cuenta');
      const accountChanged =
        student.accessMode !== dto.accessMode ||
        email !== student.email ||
        student.birthDate?.toISOString().slice(0, 10) !== dto.birthDate;
      if (
        accountChanged &&
        (await tx.dojoMembership.count({
          where: {
            userId: studentId,
            OR: [{ dojoId: { not: dojoId } }, { role: { not: 'STUDENT' } }],
          },
        }))
      )
        throw new ConflictException(
          'La cuenta también se usa en otras escuelas o como instructor. Coordina el cambio de acceso con soporte.',
        );
      if (
        dto.accessMode === 'MANAGED' &&
        (await tx.guardianLink.count({ where: { guardianId: studentId } }))
      )
        throw new BadRequestException(
          'Esta cuenta también es apoderada de otros alumnos y necesita acceso propio',
        );
      const mandate = await tx.feeMandate.findFirst({
        where: { dojoId, studentId, status: { in: ['AUTHORIZED', 'PENDING'] } },
      });
      if (
        mandate &&
        ['AUTHORIZED', 'PENDING'].includes(mandate.status) &&
        mandate.payerId !== (payer ?? studentId)
      )
        throw new ConflictException(
          'Cancela primero el cobro automático vigente antes de cambiar al responsable de pagos',
        );
      await tx.guardianLink.updateMany({
        where: { studentId, dojoId },
        data: { paymentResponsible: false },
      });
      if (payer)
        await tx.guardianLink.update({
          where: {
            guardianId_studentId_dojoId: {
              guardianId: payer,
              studentId,
              dojoId,
            },
          },
          data: { paymentResponsible: true },
        });
      await tx.user.update({
        where: { id: studentId },
        data: {
          accessMode: dto.accessMode,
          birthDate,
          email,
          ...(email !== student.email ? { emailVerifiedAt: null } : {}),
        },
      });
      if (accountChanged) {
        await tx.refreshToken.updateMany({
          where: { userId: studentId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.passwordToken.updateMany({
          where: { userId: studentId, usedAt: null },
          data: { usedAt: new Date() },
        });
      }
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'STUDENT_ACCESS',
          entityId: studentId,
          action: 'ACCESS_UPDATED',
          summary: `Modalidad: ${dto.accessMode}. Responsable de pagos: ${payer ? 'apoderado' : 'alumno adulto'}.`,
        },
      });
    });
    return this.read(dojoId, studentId, actorId);
  }
}
