import { preserveEnrollmentDocuments } from '../school-management/student-documents.service';
import { assertRequiredDocuments } from '../school-management/enrollment-requirements';
import {
  calendarChanges,
  sessionOverride,
} from '../school-operations/class-calendar';
import {
  promoteSlotMakeups,
  lockMakeupSlot,
} from '../attendance/makeup-capacity';
import {
  DelegatedEnrollmentStageDto,
  EnrollmentStageDto,
} from './enrollment.dto';
import { nowInChile } from '../schedule/schedule.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { Prisma, UserRole } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { ScopedAccessService } from '../authorization/scoped-access.service';
import {
  isManagedEmail,
  isMinor,
  managedEmail,
} from '../authorization/student-access';
import {
  PasswordTokensService,
  unusablePasswordHash,
} from '../auth/password-tokens.service';
import { BillingService } from '../billing/billing.service';
import { normalizeRut } from '../common/rut';
import { uniqueDojoSlug } from '../common/slug';
import {
  CONSENT_CATALOG,
  CONSENT_KINDS,
  CONSENT_VERSION,
  CONSENT_VERSIONS,
  REQUIRED_CONSENTS,
  consentText,
  type ConsentKind,
} from '../consents/consents.catalog';
import { isDemoEmail, DEMO_DOJO_SLUG } from '../demo/demo.catalog';
import {
  enrollmentEmail,
  enrollmentReviewedEmail,
  appPublicUrl,
} from '../mail/mail.templates';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { EnrollmentDto, ReviewEnrollmentDto } from './enrollment.dto';

const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');
type Decision = {
  kind: ConsentKind;
  granted: boolean;
  version: string;
  textSnapshot: string;
};
@Injectable()
export class EnrollmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly mail: MailService,
    private readonly tokens: PasswordTokensService,
    private readonly billing: BillingService,
    private readonly scoped: ScopedAccessService,
  ) {}

  private async school(slug: string) {
    const dojo = await this.prisma.dojo.findUnique({
      where: { slug },
      select: {
        id: true,
        name: true,
        slug: true,
        styleId: true,
        enrollmentOpen: true,
      },
    });
    if (!dojo?.enrollmentOpen || slug === DEMO_DOJO_SLUG)
      throw new NotFoundException(
        'Esta escuela no está recibiendo inscripciones por este enlace.',
      );
    return dojo;
  }
  async form(slug: string) {
    const school = await this.school(slug);
    return {
      name: school.name,
      slug: school.slug,
      requirements: await this.prisma.enrollmentRequirement.findMany({
        where: { dojoId: school.id, archivedAt: null },
        orderBy: { createdAt: 'asc' },
        select: { id: true, title: true, required: true, expiryRequired: true },
      }),
      consents: CONSENT_CATALOG,
      consentVersion: CONSENT_VERSION,
    };
  }
  async submit(slug: string, dto: EnrollmentDto) {
    const school = await this.school(slug);
    if (dto.website) return { ok: true };
    if (!this.mail.enabled)
      throw new ServiceUnavailableException(
        'La inscripción por correo no está disponible por ahora. Contacta a la escuela.',
      );
    await this.tokens.assertSchoolCanInvite(school.id);
    if (
      [dto.studentName, dto.contactName, dto.emergencyName].some(
        (name) => name.trim().length < 2,
      )
    )
      throw new BadRequestException(
        'Completa los nombres del alumno, responsable y contacto de emergencia',
      );
    if (dto.forChild && !dto.relation?.trim())
      throw new BadRequestException('Indica tu relación con el alumno');
    if (
      [dto.contactPhone, dto.emergencyPhone].some(
        (phone) => phone.replace(/[^0-9]/g, '').length < 8,
      )
    )
      throw new BadRequestException('Revisa los teléfonos de contacto');
    const birthDate = new Date(`${dto.birthDate}T00:00:00Z`);
    if (birthDate > new Date() || birthDate.getUTCFullYear() < 1900)
      throw new BadRequestException('Revisa la fecha de nacimiento');
    const rut = normalizeRut(dto.studentRut);
    if (!rut) throw new BadRequestException('Revisa el RUT del alumno');
    const contactEmail = dto.contactEmail.trim().toLowerCase();
    const studentEmail = dto.studentEmail?.trim().toLowerCase() || null;
    if (
      isDemoEmail(contactEmail) ||
      isManagedEmail(contactEmail) ||
      (studentEmail &&
        (isDemoEmail(studentEmail) || isManagedEmail(studentEmail)))
    )
      throw new BadRequestException('Usa un correo personal válido');
    if (
      !dto.forChild &&
      (isMinor(birthDate) || dto.accessMode !== 'INDEPENDENT')
    )
      throw new BadRequestException(
        'La inscripción de menores debe realizarla su apoderado',
      );
    if (dto.forChild && dto.accessMode === 'INDEPENDENT')
      throw new BadRequestException(
        'Elige acceso gestionado o compartido para una inscripción por apoderado',
      );
    if (
      dto.accessMode === 'SHARED' &&
      (!studentEmail || studentEmail === contactEmail)
    )
      throw new BadRequestException(
        'El acceso compartido necesita un correo propio del alumno, distinto al del apoderado',
      );
    const decisions: Decision[] = CONSENT_KINDS.map((kind) => {
      const choice = dto.decisions.filter((d) => d.kind === kind);
      if (choice.length !== 1)
        throw new BadRequestException(
          'Responde cada una de las tres autorizaciones',
        );
      if (REQUIRED_CONSENTS.includes(kind) && !choice[0].granted)
        throw new BadRequestException(
          'Para inscribirse hay que aceptar participación y lesiones. El uso de imagen es opcional.',
        );
      return {
        kind,
        granted: choice[0].granted,
        version: CONSENT_VERSIONS[kind],
        textSnapshot: consentText(kind),
      };
    });
    // Rate limit the destination too; the public response never reveals existing accounts or RUTs.
    const recent = await this.prisma.enrollmentRequest.count({
      where: {
        contactEmail,
        createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
      },
    });
    if (recent >= 5)
      throw new BadRequestException(
        'Ya enviamos varias solicitudes a ese correo. Espera una hora antes de volver a intentar.',
      );
    const raw = randomBytes(32).toString('base64url');
    const request = await this.prisma.enrollmentRequest.create({
      data: {
        dojoId: school.id,
        studentName: dto.studentName.trim(),
        studentRut: rut,
        birthDate,
        studentEmail: dto.forChild ? studentEmail : contactEmail,
        accessMode: dto.accessMode,
        contactName: dto.contactName.trim(),
        contactEmail,
        contactPhone: dto.contactPhone.trim(),
        relation: dto.relation?.trim() || null,
        forChild: dto.forChild,
        emergencyName: dto.emergencyName.trim(),
        emergencyPhone: dto.emergencyPhone.trim(),
        medicalNotes: dto.medicalNotes?.trim() || null,
        decisions,
        tokenHash: hash(raw),
        tokenExpiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
      },
    });
    const sent = await this.mail.send(
      enrollmentEmail({
        to: contactEmail,
        schoolName: school.name,
        childName: request.studentName,
        link: `${appPublicUrl()}/inscripcion/verificar?token=${encodeURIComponent(raw)}`,
      }),
    );
    if (!sent) {
      await this.prisma.enrollmentRequest.delete({ where: { id: request.id } });
      throw new ServiceUnavailableException(
        'No se pudo enviar la verificación. Vuelve a intentar.',
      );
    }
    return { ok: true };
  }
  async inspect(token: string) {
    const request = await this.tokenRequest(token);
    const trialSlot = request.trialSlotId
      ? await this.prisma.classSlot.findFirst({
          where: {
            id: request.trialSlotId,
            dojoId: request.dojoId,
            archivedAt: null,
          },
        })
      : null;
    const trialDay = request.trialDate?.toISOString().slice(0, 10);
    const effective =
      trialSlot && trialDay
        ? sessionOverride(
            trialSlot,
            trialDay,
            await calendarChanges(
              this.prisma,
              [request.dojoId],
              trialDay,
              trialDay,
            ),
          )
        : null;
    return {
      trial:
        request.trialReservedAt && trialDay
          ? {
              date: trialDay,
              name: trialSlot?.name ?? 'Clase no disponible',
              startTime: effective?.startTime ?? null,
              endTime: effective?.endTime ?? null,
              available: !!effective,
            }
          : null,
      studentName: request.studentName,
      contactName: request.contactName,
      schoolName: request.dojo.name,
      decisions: request.decisions,
      alreadyVerified: Boolean(request.verifiedAt),
    };
  }
  private async tokenRequest(token: string) {
    const request = await this.prisma.enrollmentRequest.findUnique({
      where: { tokenHash: hash(token) },
      include: { dojo: { select: { name: true, enrollmentOpen: true } } },
    });
    if (
      !request ||
      !request.tokenExpiresAt ||
      request.tokenExpiresAt < new Date() ||
      !['PENDING_EMAIL', 'PENDING_REVIEW'].includes(request.status)
    )
      throw new BadRequestException(
        'El enlace venció o ya fue utilizado. Envía una nueva solicitud o consulta a la escuela.',
      );
    return request;
  }
  async verify(token: string) {
    const request = await this.tokenRequest(token);
    if (request.verifiedAt) return { ok: true };
    const updated = await this.prisma.enrollmentRequest.updateMany({
      where: { id: request.id, status: 'PENDING_EMAIL', verifiedAt: null },
      data: { status: 'PENDING_REVIEW', verifiedAt: new Date() },
    });
    if (updated.count) {
      // A minimal notice, without RUT, health details, or consent choices in email.
      const staff = await this.prisma.dojoMembership.findMany({
        where: { dojoId: request.dojoId, role: 'PROFESSOR' },
        select: { user: { select: { email: true } } },
      });
      for (const { user } of staff)
        if (!isDemoEmail(user.email))
          await this.mail.send(
            enrollmentReviewedEmail({
              to: user.email,
              schoolName: request.dojo.name,
              text: 'Hay una nueva inscripción con correo verificado para revisar.',
              link: `${appPublicUrl()}/dojos/${request.dojoId}/inscripciones`,
            }),
          );
    }
    return { ok: true };
  }
  async settings(dojoId: string, actorId: string) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const dojo = await this.prisma.dojo.findUniqueOrThrow({
      where: { id: dojoId },
      select: { slug: true, enrollmentOpen: true },
    });
    return {
      open: dojo.enrollmentOpen,
      url: dojo.slug ? `${appPublicUrl()}/e/${dojo.slug}/inscripcion` : null,
    };
  }
  async setOpen(dojoId: string, actorId: string, open: boolean) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    if (open) {
      if (!this.mail.enabled)
        throw new BadRequestException(
          'Configura el envío de correos antes de abrir las inscripciones',
        );
      await this.tokens.assertSchoolCanInvite(dojoId);
    }
    const dojo = await this.prisma.dojo.findUniqueOrThrow({
      where: { id: dojoId },
      select: { slug: true, name: true },
    });
    await this.prisma.dojo.update({
      where: { id: dojoId },
      data: {
        enrollmentOpen: open,
        ...(!dojo.slug
          ? { slug: await uniqueDojoSlug(this.prisma, dojo.name) }
          : {}),
      },
    });
    return this.settings(dojoId, actorId);
  }
  async list(dojoId: string, actorId: string, id?: string) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    return this.prisma.enrollmentRequest.findMany({
      where: { dojoId, ...(id ? { id } : {}) },
      omit: { tokenHash: true, tokenExpiresAt: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }
  listDelegated(dojoId: string, actorId: string, cursor?: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.scoped.assertAcademic(actorId, dojoId, 'enrollments.read', tx);
      const rows = await tx.enrollmentRequest.findMany({
        where: {
          dojoId,
          status: 'PENDING_REVIEW',
          verifiedAt: { not: null },
          ...(cursor ? { id: { gt: cursor } } : {}),
        },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          studentName: true,
          reviewStage: true,
          stageUpdatedAt: true,
          trialDate: true,
          trialReservedAt: true,
          verifiedAt: true,
        },
        take: 51,
      });
      return {
        items: rows
          .slice(0, 50)
          .map(({ studentName, trialReservedAt, ...row }) => ({
            ...row,
            name: studentName,
            trialReserved: !!trialReservedAt,
          })),
        next: rows.length > 50 ? rows[49].id : null,
      };
    });
  }

  updateDelegatedStage(
    dojoId: string,
    id: string,
    actorId: string,
    dto: DelegatedEnrollmentStageDto,
  ) {
    return this.saveStage(dojoId, id, actorId, dto);
  }

  async updateStage(
    dojoId: string,
    id: string,
    actorId: string,
    dto: EnrollmentStageDto,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    return this.saveStage(dojoId, id, actorId, dto);
  }

  private async saveStage(
    dojoId: string,
    id: string,
    actorId: string,
    dto: EnrollmentStageDto | DelegatedEnrollmentStageDto,
  ) {
    const trialDate = dto.trialDate ? new Date(dto.trialDate) : null;
    if (
      trialDate &&
      (!Number.isFinite(trialDate.getTime()) ||
        trialDate.toISOString().slice(0, 10) !== dto.trialDate)
    )
      throw new BadRequestException('La fecha de prueba no es válida');
    if (
      dto.stage === 'TRIAL' &&
      (!trialDate || dto.trialDate! < nowInChile().date)
    )
      throw new BadRequestException('Elige una fecha de prueba desde hoy');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR UPDATE`;
      const delegated = 'expectedStageUpdatedAt' in dto;
      if (delegated)
        await this.scoped.assertAcademic(
          actorId,
          dojoId,
          'enrollments.stage.write',
          tx,
        );
      const row = await tx.enrollmentRequest.findFirst({
        where: { id, dojoId },
        select: {
          status: true,
          verifiedAt: true,
          stageUpdatedAt: true,
          trialReservedAt: true,
          trialDate: true,
          decisions: true,
        },
      });
      if (!row || row.status !== 'PENDING_REVIEW' || !row.verifiedAt)
        throw new ConflictException(
          'Solo se pueden organizar solicitudes verificadas pendientes de revisión',
        );
      if (
        delegated &&
        (row.stageUpdatedAt?.toISOString() ?? null) !==
          dto.expectedStageUpdatedAt
      )
        throw new ConflictException(
          'La solicitud cambió. Actualiza los datos antes de guardar.',
        );
      if (
        dto.stage === 'TRIAL' &&
        row.trialReservedAt &&
        trialDate?.getTime() !== row.trialDate?.getTime()
      )
        throw new ConflictException(
          'Modifica la fecha desde la reserva de prueba para comprobar el cupo',
        );
      if (dto.stage === 'READY') await assertRequiredDocuments(tx, dojoId, id);
      if (
        dto.stage === 'READY' &&
        (await tx.enrollmentDocument.count({
          where: {
            enrollmentId: id,
            withdrawnAt: null,
            OR: [
              { status: { not: 'ACCEPTED' } },
              { validUntil: { lt: new Date(nowInChile().date) } },
            ],
          },
        }))
      )
        throw new ConflictException(
          'Revisa los documentos adjuntos antes de marcar la solicitud como lista',
        );
      if (dto.stage === 'TRIAL' || dto.stage === 'READY') {
        const decisions = row.decisions as unknown as Array<{
          kind: string;
          version: string;
          granted: boolean;
        }>;
        if (
          !Array.isArray(decisions) ||
          REQUIRED_CONSENTS.some(
            (kind) =>
              !decisions.some(
                (d) =>
                  d.kind === kind &&
                  d.granted === true &&
                  d.version === CONSENT_VERSIONS[kind],
              ),
          )
        )
          throw new ConflictException(
            'Faltan autorizaciones obligatorias vigentes. Se necesita una nueva solicitud',
          );
      }
      const changed: Prisma.EnrollmentRequestUpdateInput = {
        reviewStage: dto.stage,
        trialDate: dto.stage === 'TRIAL' ? trialDate : row.trialDate,
        stageUpdatedAt: new Date(
          Math.max(Date.now(), (row.stageUpdatedAt?.getTime() ?? 0) + 1),
        ),
      };
      if (!delegated) changed.stageNote = dto.note?.trim() || null;
      await tx.enrollmentRequest.update({
        where: { id },
        data: changed,
      });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'ENROLLMENT',
          entityId: id,
          action: 'ENROLLMENT_STAGE',
          summary: `Etapa de inscripción: ${dto.stage}`,
        },
      });
      return { ok: true };
    });
  }
  async review(
    dojoId: string,
    id: string,
    actorId: string,
    dto: ReviewEnrollmentDto,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const password =
      dto.status === 'APPROVED' ? await unusablePasswordHash() : '';
    const result = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR UPDATE`;
        const request = await tx.enrollmentRequest.findFirst({
          where: { id, dojoId },
          include: { dojo: { select: { styleId: true, name: true } } },
        });
        if (!request) throw new NotFoundException('Solicitud no encontrada');
        if (request.status === dto.status && request.reviewedAt)
          return {
            studentId: request.studentId,
            invitationUser: null,
            request,
            alreadyReviewed: true,
            inviteChild: false,
          };
        if (request.status !== 'PENDING_REVIEW' || !request.verifiedAt)
          throw new ConflictException(
            'La solicitud debe tener correo verificado y estar pendiente de revisión',
          );
        if (dto.status === 'APPROVED' && request.reviewStage !== 'READY')
          throw new ConflictException(
            'Marca la solicitud como lista para matricular antes de aprobar',
          );
        if (dto.status === 'APPROVED')
          await assertRequiredDocuments(tx, dojoId, id);
        if (
          dto.status === 'APPROVED' &&
          (await tx.enrollmentDocument.count({
            where: {
              enrollmentId: id,
              withdrawnAt: null,
              OR: [
                { status: { not: 'ACCEPTED' } },
                { validUntil: { lt: new Date(nowInChile().date) } },
              ],
            },
          }))
        )
          throw new ConflictException(
            'Hay documentos adjuntos pendientes de aceptar',
          );
        if (dto.status === 'REJECTED') {
          await tx.enrollmentRequest.update({
            where: { id },
            data: {
              status: 'REJECTED',
              reviewedAt: new Date(),
              reviewedById: actorId,
              reviewNote: dto.note?.trim(),
              tokenHash: null,
            },
          });
          await tx.auditEvent.create({
            data: {
              dojoId,
              actorId,
              entity: 'ENROLLMENT',
              entityId: id,
              action: 'ENROLLMENT_REJECTED',
              summary: 'Solicitud de inscripción rechazada',
            },
          });
          return {
            studentId: null,
            invitationUser: null,
            request,
            inviteChild: false,
          };
        }
        const decisions = request.decisions as unknown as Decision[];
        if (
          CONSENT_KINDS.some(
            (kind) =>
              !decisions.some(
                (d) =>
                  d.kind === kind &&
                  d.version === CONSENT_VERSIONS[kind] &&
                  (!REQUIRED_CONSENTS.includes(kind) || d.granted),
              ),
          )
        )
          throw new ConflictException(
            'Las autorizaciones cambiaron. Se necesita una nueva solicitud con los textos vigentes.',
          );
        const grade = dto.gradeId
          ? await tx.grade.findUnique({ where: { id: dto.gradeId } })
          : null;
        if (!grade || grade.styleId !== request.dojo.styleId)
          throw new BadRequestException(
            'Selecciona un grado válido de esta escuela',
          );
        let contact = await tx.user.findUnique({
          where: { email: request.contactEmail },
        });
        if (
          contact &&
          (contact.role === 'ADMIN' ||
            isMinor(contact.birthDate) ||
            contact.accessMode === 'MANAGED')
        )
          throw new BadRequestException(
            'La cuenta responsable necesita revisión. Contacta a soporte.',
          );
        let invitationUser: { id: string; email: string; name: string } | null =
          null;
        if (!contact) {
          contact = await tx.user.create({
            data: {
              name: request.contactName,
              email: request.contactEmail,
              password,
              role: request.forChild ? UserRole.GUARDIAN : UserRole.STUDENT,
              emailVerifiedAt: request.verifiedAt,
              termsAcceptedAt: request.createdAt,
              termsVersion: '2026-10-07',
              phone: request.contactPhone,
            },
          });
          invitationUser = contact;
        }
        let inviteChild = false;
        let student = await tx.user.findUnique({
          where: { rut: request.studentRut },
        });
        if (student) {
          const links = request.forChild
            ? await tx.guardianLink.findMany({
                where: { guardianId: contact.id, studentId: student.id },
                select: { dojoId: true },
              })
            : [];
          const known = request.forChild
            ? links.length > 0 &&
              (await tx.dojoMembership.count({
                where: {
                  userId: student.id,
                  role: 'STUDENT',
                  dojoId: { in: links.map((link) => link.dojoId) },
                },
              })) > 0
            : student.id === contact.id;
          if (!known)
            throw new ConflictException(
              'El alumno ya tiene un perfil. Su responsable debe coordinar la vinculación con soporte para conservar el historial.',
            );
          if (
            student.birthDate &&
            student.birthDate.toISOString().slice(0, 10) !==
              request.birthDate.toISOString().slice(0, 10)
          )
            throw new ConflictException(
              'La fecha de nacimiento no coincide con la ficha existente',
            );
          if (!student.birthDate)
            student = await tx.user.update({
              where: { id: student.id },
              data: { birthDate: request.birthDate },
            });
        } else if (!request.forChild) {
          if (contact.rut && contact.rut !== request.studentRut)
            throw new ConflictException(
              'El RUT no coincide con la cuenta del solicitante',
            );
          student = await tx.user.update({
            where: { id: contact.id },
            data: {
              rut: request.studentRut,
              birthDate: request.birthDate,
              role: contact.role === 'GUARDIAN' ? 'STUDENT' : contact.role,
            },
          });
        } else {
          const childId = randomUUID();
          const email =
            request.accessMode === 'MANAGED'
              ? managedEmail(childId)
              : request.studentEmail!;
          if (await tx.user.findUnique({ where: { email } }))
            throw new ConflictException(
              'El correo del alumno ya tiene cuenta. Revisa la vinculación con soporte.',
            );
          inviteChild = request.accessMode === 'SHARED';
          student = await tx.user.create({
            data: {
              id: childId,
              name: request.studentName,
              rut: request.studentRut,
              birthDate: request.birthDate,
              email,
              accessMode: request.accessMode,
              password,
              role: 'STUDENT',
            },
          });
        }
        if (!request.forChild && student.role === 'GUARDIAN')
          student = await tx.user.update({
            where: { id: student.id },
            data: { role: 'STUDENT' },
          });
        if (student.id === contact.id && request.forChild)
          throw new BadRequestException(
            'El alumno y el apoderado deben ser personas distintas',
          );
        if (
          await tx.dojoMembership.findUnique({
            where: { userId_dojoId: { userId: student.id, dojoId } },
          })
        )
          throw new ConflictException(
            'El alumno ya pertenece a la escuela. Actualiza su ficha existente.',
          );
        await this.billing.assertCanAddStudentSeat(dojoId, student.id, tx);
        await tx.dojoMembership.create({
          data: { userId: student.id, dojoId, role: 'STUDENT' },
        });
        await tx.studentGrade.create({
          data: { userId: student.id, dojoId, gradeId: grade.id },
        });
        await tx.userStyle.upsert({
          where: {
            userId_styleId: {
              userId: student.id,
              styleId: request.dojo.styleId,
            },
          },
          create: {
            userId: student.id,
            styleId: request.dojo.styleId,
            gradeId: grade.id,
          },
          update: {},
        });
        await tx.gradePromotion.create({
          data: {
            userId: student.id,
            dojoId,
            toGradeId: grade.id,
            promotedById: actorId,
            notes: 'Inscripción aprobada',
          },
        });
        if (request.forChild)
          await tx.guardianLink.create({
            data: {
              studentId: student.id,
              dojoId,
              guardianId: contact.id,
              relation: request.relation,
              paymentResponsible: true,
              createdById: actorId,
            },
          });
        await tx.studentProfile.create({
          data: {
            userId: student.id,
            dojoId,
            emergencyName: request.emergencyName,
            emergencyPhone: request.emergencyPhone,
            medicalNotes: request.medicalNotes,
          },
        });
        await tx.consentRecord.createMany({
          data: decisions.map((d) => ({
            ...d,
            userId: student.id,
            dojoId,
            source: request.forChild ? 'GUARDIAN' : 'SELF',
            recordedById: contact.id,
            signerName: contact.name,
            signerIsGuardian: request.forChild,
            createdAt: request.verifiedAt!,
          })),
        });
        await preserveEnrollmentDocuments(tx, id, dojoId, student.id);
        await tx.enrollmentRequest.update({
          where: { id },
          data: {
            status: 'APPROVED',
            studentId: student.id,
            reviewedById: actorId,
            reviewedAt: new Date(),
            reviewNote: dto.note?.trim(),
            tokenHash: null,
            medicalNotes: null,
          },
        });
        await tx.auditEvent.create({
          data: {
            dojoId,
            actorId,
            entity: 'ENROLLMENT',
            entityId: id,
            action: 'ENROLLMENT_APPROVED',
            summary:
              'Matrícula aprobada con autorizaciones obligatorias verificadas',
          },
        });
        return { studentId: student.id, invitationUser, request, inviteChild };
      },
      { timeout: 15000 },
    );
    if (result.alreadyReviewed)
      return { ok: true, studentId: result.studentId, invitation: null };
    if (result.request.trialSlotId)
      await this.prisma
        .$transaction(async (tx) => {
          await lockMakeupSlot(tx, dojoId, result.request.trialSlotId);
          await promoteSlotMakeups(
            tx,
            dojoId,
            result.request.trialSlotId!,
            actorId,
          );
        })
        .catch(() => undefined);
    let invitation: 'sent' | 'failed' | null = null;
    if (result.invitationUser)
      invitation = (await this.tokens.sendInvite(
        result.invitationUser,
        result.request.dojo.name,
        result.request.forChild ? result.request.studentName : undefined,
      ))
        ? 'sent'
        : 'failed';
    else
      await this.mail.send(
        enrollmentReviewedEmail({
          to: result.request.contactEmail,
          schoolName: result.request.dojo.name,
          text:
            dto.status === 'APPROVED'
              ? 'La escuela aprobó tu inscripción. Ingresa con tu cuenta para revisar la información.'
              : 'La escuela revisó tu solicitud y no la aprobó. Contacta al profesor para más información.',
          link: `${appPublicUrl()}/login`,
        }),
      );
    if (
      dto.status === 'APPROVED' &&
      result.inviteChild &&
      result.studentId &&
      result.request.studentEmail
    ) {
      const child = await this.prisma.user.findUniqueOrThrow({
        where: { id: result.studentId },
      });
      if (!isManagedEmail(child.email))
        await this.tokens.sendInvite(child, result.request.dojo.name);
    }
    return { ok: true, studentId: result.studentId, invitation };
  }
}
