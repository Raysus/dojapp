import { scanDocument } from '../common/document-malware';
import { safeDocumentFilename } from '../common/document-filename';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import {
  REQUIRED_CONSENTS,
  CONSENT_VERSIONS,
} from '../consents/consents.catalog';
import { nowInChile } from '../schedule/schedule.util';
import {
  sessionOverride,
  calendarChanges,
} from '../school-operations/class-calendar';
import { promoteSlotMakeups } from '../attendance/makeup-capacity';
import { trialSeats } from './trial-capacity';
import { DocumentReviewDto, TrialBookingDto } from './management.dto';
export const DOCUMENT_SIZE = 3 * 1024 * 1024;
const selectDocument = {
  id: true,
  requirementId: true,
  validUntil: true,
  name: true,
  mime: true,
  size: true,
  status: true,
  reviewNote: true,
  createdAt: true,
  updatedAt: true,
  withdrawnAt: true,
};
@Injectable()
export class EnrollmentExtrasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}
  private async professor(
    tx: import('@prisma/client').Prisma.TransactionClient,
    dojoId: string,
    actorId: string,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId"=${actorId} FOR SHARE`;
    const member = await tx.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
    });
    if (member?.role !== 'PROFESSOR')
      throw new ConflictException(
        'Tu acceso a la escuela cambió. Vuelve a ingresar.',
      );
  }
  async token(token: string) {
    const r = await this.prisma.enrollmentRequest.findUnique({
      where: { tokenHash: createHash('sha256').update(token).digest('hex') },
    });
    if (
      !r ||
      !r.verifiedAt ||
      r.status !== 'PENDING_REVIEW' ||
      !r.tokenExpiresAt ||
      r.tokenExpiresAt < new Date()
    )
      throw new NotFoundException(
        'El enlace ya no está disponible. Contacta a la escuela.',
      );
    return r;
  }
  private async staff(dojoId: string, actorId: string, id: string) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const row = await this.prisma.enrollmentRequest.findFirst({
      where: { id, dojoId },
    });
    if (!row) throw new NotFoundException('Inscripción no encontrada');
    return row;
  }
  async documents(id: string) {
    return this.prisma.enrollmentDocument.findMany({
      where: { enrollmentId: id, withdrawnAt: null },
      select: selectDocument,
      orderBy: { createdAt: 'desc' },
    });
  }
  async publicDocuments(token: string) {
    const r = await this.token(token);
    const docs = await this.documents(r.id);
    await this.token(token);
    return docs;
  }
  async staffDocuments(dojoId: string, actorId: string, id: string) {
    await this.staff(dojoId, actorId, id);
    return this.documents(id);
  }
  async upload(
    token: string,
    file?: { buffer: Buffer; originalname: string; size: number },
    metadata?: { requirementId?: string; validUntil?: string },
  ) {
    const r = await this.token(token);
    if (!file || !file.size || file.size > DOCUMENT_SIZE)
      throw new BadRequestException('Adjunta un PDF, JPG o PNG de hasta 3 MB');
    await scanDocument(file.buffer);
    const bytes = file.buffer;
    const mime =
      bytes.subarray(0, 5).toString() === '%PDF-'
        ? 'application/pdf'
        : bytes
              .subarray(0, 8)
              .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          ? 'image/png'
          : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
            ? 'image/jpeg'
            : null;
    if (!mime)
      throw new BadRequestException(
        'El archivo debe ser un PDF, JPG o PNG válido',
      );
    const cleanName =
      safeDocumentFilename(file.originalname)
        .replace(/\.[^.]*$/, '')
        .slice(0, 100) || 'documento';
    const name =
      cleanName +
      (mime === 'application/pdf'
        ? '.pdf'
        : mime === 'image/png'
          ? '.png'
          : '.jpg');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${r.dojoId} FOR NO KEY UPDATE`;
      const fresh = await tx.enrollmentRequest.findUniqueOrThrow({
        where: { id: r.id },
      });
      if (
        fresh.status !== 'PENDING_REVIEW' ||
        fresh.tokenHash !== r.tokenHash ||
        !fresh.verifiedAt ||
        !fresh.tokenExpiresAt ||
        fresh.tokenExpiresAt < new Date()
      )
        throw new ConflictException(
          'La inscripción cambió. Actualiza antes de adjuntar.',
        );
      if (
        (await tx.enrollmentDocument.count({
          where: { enrollmentId: r.id },
        })) >= 15
      )
        throw new BadRequestException(
          'Esta solicitud alcanzó el máximo de 15 archivos contando reemplazos. Contacta a la escuela.',
        );
      if (
        (await tx.enrollmentDocument.count({
          where: { enrollmentId: r.id, withdrawnAt: null },
        })) >= 5
      )
        throw new BadRequestException(
          'Puedes mantener hasta cinco documentos. Retira uno antes de reemplazarlo.',
        );
      const requirement = metadata?.requirementId
        ? await tx.enrollmentRequirement.findFirst({
            where: {
              id: metadata.requirementId,
              dojoId: r.dojoId,
              archivedAt: null,
            },
          })
        : null;
      if (metadata?.requirementId && !requirement)
        throw new BadRequestException(
          'El requisito ya no está disponible. Actualiza la lista.',
        );
      const validUntil = metadata?.validUntil
        ? new Date(metadata.validUntil)
        : null;
      if (
        validUntil &&
        (!Number.isFinite(validUntil.getTime()) ||
          validUntil.toISOString().slice(0, 10) !== metadata!.validUntil ||
          metadata!.validUntil < nowInChile().date)
      )
        throw new BadRequestException(
          'Indica una fecha de vencimiento vigente',
        );
      if (requirement?.expiryRequired && !validUntil)
        throw new BadRequestException(
          'Este documento requiere fecha de vencimiento',
        );
      const doc = await tx.enrollmentDocument.create({
        data: {
          enrollmentId: r.id,
          requirementId: requirement?.id ?? null,
          validUntil,
          name,
          mime,
          size: file.size,
          bytes: new Uint8Array(bytes),
        },
        select: selectDocument,
      });
      if (fresh.reviewStage === 'READY')
        await tx.enrollmentRequest.update({
          where: { id: r.id },
          data: { reviewStage: 'DOCUMENTS', stageUpdatedAt: new Date() },
        });
      return doc;
    });
  }
  async withdraw(token: string, id: string) {
    const r = await this.token(token);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${r.dojoId} FOR NO KEY UPDATE`;
      const fresh = await tx.enrollmentRequest.findUniqueOrThrow({
        where: { id: r.id },
      });
      if (
        fresh.status !== 'PENDING_REVIEW' ||
        fresh.tokenHash !== r.tokenHash ||
        !fresh.verifiedAt ||
        !fresh.tokenExpiresAt ||
        fresh.tokenExpiresAt < new Date()
      )
        throw new ConflictException('La inscripción ya cambió');
      const result = await tx.enrollmentDocument.updateMany({
        where: { id, enrollmentId: r.id, withdrawnAt: null },
        data: { withdrawnAt: new Date() },
      });
      if (!result.count) throw new NotFoundException('Documento no disponible');
      if (fresh.reviewStage === 'READY')
        await tx.enrollmentRequest.update({
          where: { id: r.id },
          data: { reviewStage: 'DOCUMENTS', stageUpdatedAt: new Date() },
        });
      return { ok: true };
    });
  }
  async download(id: string, enrollmentId: string) {
    const r = await this.prisma.enrollmentDocument.findFirst({
      where: { id, enrollmentId, withdrawnAt: null },
    });
    if (!r) throw new NotFoundException('Documento no disponible');
    await scanDocument(Buffer.from(r.bytes));
    return r;
  }
  async publicDownload(token: string, id: string) {
    const r = await this.token(token);
    return this.download(id, r.id);
  }
  async staffDownload(
    dojoId: string,
    actorId: string,
    enrollmentId: string,
    id: string,
  ) {
    await this.staff(dojoId, actorId, enrollmentId);
    return this.download(id, enrollmentId);
  }
  async reviewDocument(
    dojoId: string,
    actorId: string,
    enrollmentId: string,
    id: string,
    dto: DocumentReviewDto,
  ) {
    await this.staff(dojoId, actorId, enrollmentId);
    if (dto.status === 'REUPLOAD' && dto.note.trim().length < 3)
      throw new BadRequestException('Explica qué debe corregir la familia');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      await this.professor(tx, dojoId, actorId);
      const request = await tx.enrollmentRequest.findFirst({
        where: { id: enrollmentId, dojoId, status: 'PENDING_REVIEW' },
      });
      if (!request) throw new ConflictException('La solicitud ya fue resuelta');
      const doc = await tx.enrollmentDocument.findFirst({
        where: { id, enrollmentId, withdrawnAt: null },
      });
      if (!doc) throw new NotFoundException('Documento no disponible');
      if (
        dto.status === 'ACCEPTED' &&
        doc.validUntil &&
        doc.validUntil.toISOString().slice(0, 10) < nowInChile().date
      )
        throw new ConflictException(
          'El documento venció. Solicita un reemplazo.',
        );
      if (doc.updatedAt.toISOString() !== dto.expectedUpdatedAt)
        throw new ConflictException('El documento cambió. Actualiza la lista.');
      await tx.enrollmentDocument.update({
        where: { id },
        data: {
          status: dto.status,
          reviewNote: dto.note.trim(),
          reviewedById: actorId,
        },
      });
      if (dto.status === 'REUPLOAD' && request.reviewStage === 'READY')
        await tx.enrollmentRequest.update({
          where: { id: enrollmentId },
          data: { reviewStage: 'DOCUMENTS', stageUpdatedAt: new Date() },
        });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'EnrollmentDocument',
          entityId: id,
          action: 'DOCUMENT_REVIEWED',
          summary: `Revisión de documento: ${dto.status}`,
        },
      });
      return { ok: true };
    });
  }
  private consent(decisions: unknown) {
    const d = decisions as Array<{
      kind: string;
      version: string;
      granted: boolean;
    }>;
    if (
      !Array.isArray(d) ||
      REQUIRED_CONSENTS.some(
        (k) =>
          !d.some(
            (c) =>
              c.kind === k &&
              c.granted === true &&
              c.version === CONSENT_VERSIONS[k],
          ),
      )
    )
      throw new ConflictException(
        'Se requieren las autorizaciones obligatorias vigentes',
      );
  }
  async availability(
    dojoId: string,
    actorId: string,
    id: string,
    value: string,
    publicToken?: string,
  ) {
    if (publicToken) {
      const row = await this.token(publicToken);
      if (row.id !== id || row.dojoId !== dojoId) throw new NotFoundException();
      this.consent(row.decisions);
    } else await this.staff(dojoId, actorId, id);
    const date = new Date(value);
    if (
      !/^20\d{2}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value ||
      value < nowInChile().date ||
      date.getTime() > new Date(nowInChile().date).getTime() + 60 * 86400000
    )
      throw new BadRequestException(
        'Elige una fecha válida de los próximos 60 días',
      );
    const [slots, members, booked, changes] = await Promise.all([
      this.prisma.classSlot.findMany({
        where: { dojoId, weekday: date.getUTCDay() || 7, archivedAt: null },
        orderBy: { startTime: 'asc' },
      }),
      this.prisma.dojoMembership.findMany({
        where: { dojoId, role: 'STUDENT' },
        select: { userId: true },
      }),
      this.prisma.absenceNotice.findMany({
        where: {
          dojoId,
          makeupDate: date,
          makeupStatus: 'CONFIRMED',
          status: 'JUSTIFIED',
        },
        select: { studentId: true, makeupSlotId: true },
      }),
      calendarChanges(this.prisma, [dojoId], value, value),
    ]);
    return Promise.all(
      slots
        .map((s) => sessionOverride(s, value, changes))
        .filter(
          (s): s is NonNullable<typeof s> =>
            !!s &&
            (value !== nowInChile().date || s.startTime > nowInChile().time),
        )
        .map(async (s) => {
          const active = new Set(members.map((m) => m.userId));
          const assigned = s.rosterConfigured
            ? s.studentIds.filter((i) => active.has(i))
            : [...active];
          const occupied = new Set([
            ...assigned,
            ...booked
              .filter((b) => b.makeupSlotId === s.id && active.has(b.studentId))
              .map((b) => b.studentId),
          ]).size;
          const trials = await trialSeats(this.prisma, dojoId, s.id, date);
          return {
            id: s.id,
            name: s.name,
            startTime: s.startTime,
            endTime: s.endTime,
            available:
              s.capacity == null
                ? null
                : Math.max(0, s.capacity - occupied - trials),
          };
        }),
    );
  }
  async reserve(
    dojoId: string,
    actorId: string,
    id: string,
    dto: TrialBookingDto,
    publicToken?: string,
  ) {
    if (publicToken) {
      const row = await this.token(publicToken);
      if (row.id !== id || row.dojoId !== dojoId) throw new NotFoundException();
    } else await this.staff(dojoId, actorId, id);
    const date = new Date(dto.date);
    if (
      !/^20\d{2}-\d{2}-\d{2}$/.test(dto.date) ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== dto.date ||
      dto.date < nowInChile().date ||
      date.getTime() > new Date(nowInChile().date).getTime() + 60 * 86400000
    )
      throw new BadRequestException('Elige una fecha de los próximos 60 días');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      if (!publicToken) await this.professor(tx, dojoId, actorId);
      await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "dojoId"=${dojoId} ORDER BY "id" FOR UPDATE`;
      const r = await tx.enrollmentRequest.findFirst({
        where: {
          id,
          dojoId,
          status: 'PENDING_REVIEW',
          verifiedAt: { not: null },
        },
      });
      if (!r)
        throw new ConflictException(
          'Se requiere una solicitud verificada pendiente de revisión',
        );
      if (
        publicToken &&
        (r.tokenHash !==
          createHash('sha256').update(publicToken).digest('hex') ||
          !r.tokenExpiresAt ||
          r.tokenExpiresAt < new Date())
      )
        throw new ConflictException('El enlace ya no está disponible');
      if (
        publicToken &&
        !(await tx.trialOffer.findUnique({
          where: { dojoId_slotId: { dojoId, slotId: dto.slotId } },
        }))
      )
        throw new ConflictException(
          'La escuela no ofrece esta clase para reservas familiares',
        );
      this.consent(r.decisions);
      const raw = await tx.classSlot.findFirst({
        where: {
          id: dto.slotId,
          dojoId,
          archivedAt: null,
          weekday: date.getUTCDay() || 7,
        },
      });
      const changes = await calendarChanges(tx, [dojoId], dto.date, dto.date);
      const slot = raw ? sessionOverride(raw, dto.date, changes) : null;
      if (
        !slot ||
        (dto.date === nowInChile().date && slot.startTime <= nowInChile().time)
      )
        throw new ConflictException('La sesión ya no está disponible');
      if (
        r.trialSlotId === slot.id &&
        r.trialDate?.getTime() === date.getTime() &&
        r.trialReservedAt
      )
        return { ok: true };
      const known = await tx.user.findFirst({
        where: {
          rut: r.studentRut,
          dojoMemberships: { some: { dojoId, role: 'STUDENT' } },
        },
      });
      if (known)
        throw new ConflictException(
          'El alumno ya está matriculado en esta escuela. Asígnalo a su grupo.',
        );
      if (
        await tx.enrollmentRequest.findFirst({
          where: {
            dojoId,
            studentRut: r.studentRut,
            id: { not: id },
            status: 'PENDING_REVIEW',
            trialReservedAt: { not: null },
            trialDate: date,
          },
        })
      )
        throw new ConflictException(
          'Ya existe una reserva de prueba de este alumno en esa fecha',
        );
      await promoteSlotMakeups(
        tx,
        dojoId,
        slot.id,
        publicToken ? null : actorId,
      );
      const [members, booked] = await Promise.all([
        tx.dojoMembership.findMany({
          where: { dojoId, role: 'STUDENT' },
          select: { userId: true },
        }),
        tx.absenceNotice.findMany({
          where: {
            dojoId,
            makeupSlotId: slot.id,
            makeupDate: date,
            makeupStatus: 'CONFIRMED',
            status: 'JUSTIFIED',
          },
          select: { studentId: true },
        }),
      ]);
      const active = new Set(members.map((m) => m.userId));
      const occupied =
        new Set([
          ...(slot.rosterConfigured
            ? slot.studentIds.filter((i) => active.has(i))
            : [...active]),
          ...booked
            .filter((b) => active.has(b.studentId))
            .map((b) => b.studentId),
        ]).size + (await trialSeats(tx, dojoId, slot.id, date));
      if (slot.capacity != null && occupied >= slot.capacity)
        throw new ConflictException(
          'La clase está completa. Elige otra sesión.',
        );
      const previous = r.trialSlotId;
      const reservedAt = new Date();
      await tx.enrollmentRequest.update({
        where: { id },
        data: {
          trialDate: date,
          trialSlotId: slot.id,
          trialReservedAt: reservedAt,
          firstTrialReservedAt:
            r.firstTrialReservedAt ?? r.trialReservedAt ?? reservedAt,
          ...(r.trialAttendance === 'MISSED' &&
          r.trialAttendanceOn?.getTime() !== date.getTime()
            ? { trialAttendance: null, trialAttendanceOn: null }
            : {}),
          reviewStage: 'TRIAL',
          stageUpdatedAt: new Date(),
        },
      });
      if (previous)
        await promoteSlotMakeups(
          tx,
          dojoId,
          previous,
          publicToken ? null : actorId,
        );
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId: publicToken ? null : actorId,
          entity: 'EnrollmentRequest',
          entityId: id,
          action: publicToken ? 'FAMILY_TRIAL_RESERVED' : 'TRIAL_RESERVED',
          summary: `${publicToken ? 'Reserva familiar' : 'Reserva de prueba'}: ${dto.date}`,
        },
      });
      return { ok: true };
    });
  }
  async cancel(dojoId: string, actorId: string, id: string) {
    await this.staff(dojoId, actorId, id);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      await this.professor(tx, dojoId, actorId);
      await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "dojoId"=${dojoId} ORDER BY "id" FOR UPDATE`;
      const row = await tx.enrollmentRequest.findFirst({
        where: { id, dojoId, status: 'PENDING_REVIEW' },
      });
      if (!row) throw new NotFoundException('Inscripción no encontrada');
      await tx.enrollmentRequest.update({
        where: { id },
        data: { trialReservedAt: null, trialSlotId: null },
      });
      if (row.trialSlotId)
        await promoteSlotMakeups(tx, dojoId, row.trialSlotId, actorId);
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'EnrollmentRequest',
          entityId: id,
          action: 'TRIAL_CANCELLED',
          summary: 'Reserva de prueba cancelada',
        },
      });
      return { ok: true };
    });
  }
  async publicAvailability(token: string, date: string) {
    const row = await this.token(token);
    const slots = await this.availability(row.dojoId, '', row.id, date, token);
    const offers = await this.prisma.trialOffer.findMany({
      where: { dojoId: row.dojoId },
      select: { slotId: true },
    });
    await this.token(token);
    const day = row.trialDate?.toISOString().slice(0, 10);
    const raw = row.trialSlotId
      ? await this.prisma.classSlot.findFirst({
          where: { id: row.trialSlotId, dojoId: row.dojoId, archivedAt: null },
        })
      : null;
    const current =
      raw && day
        ? sessionOverride(
            raw,
            day,
            await calendarChanges(this.prisma, [row.dojoId], day, day),
          )
        : null;
    await this.token(token);
    return {
      slots: slots.filter((s) => offers.some((o) => o.slotId === s.id)),
      reservation:
        row.trialReservedAt && day
          ? {
              slotId: row.trialSlotId,
              date: day,
              name: raw?.name ?? 'Clase no disponible',
              startTime: current?.startTime ?? null,
              endTime: current?.endTime ?? null,
              available:
                !!current &&
                (day > nowInChile().date ||
                  (day === nowInChile().date &&
                    current.startTime > nowInChile().time)),
            }
          : null,
    };
  }
  async publicReserve(token: string, dto: TrialBookingDto) {
    const row = await this.token(token);
    return this.reserve(row.dojoId, '', row.id, dto, token);
  }
  async publicCancel(token: string) {
    const row = await this.token(token);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${row.dojoId} FOR NO KEY UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "dojoId"=${row.dojoId} ORDER BY "id" FOR UPDATE`;
      const fresh = await tx.enrollmentRequest.findUniqueOrThrow({
        where: { id: row.id },
      });
      if (
        fresh.status !== 'PENDING_REVIEW' ||
        fresh.tokenHash !== row.tokenHash ||
        !fresh.verifiedAt ||
        !fresh.tokenExpiresAt ||
        fresh.tokenExpiresAt < new Date()
      )
        throw new ConflictException('La inscripción cambió');
      if (!fresh.trialReservedAt) return { ok: true };
      await tx.enrollmentRequest.update({
        where: { id: row.id },
        data: {
          trialReservedAt: null,
          trialSlotId: null,
          reviewStage:
            fresh.reviewStage === 'TRIAL' ? 'NEW' : fresh.reviewStage,
          stageUpdatedAt: new Date(),
        },
      });
      if (fresh.trialSlotId)
        await promoteSlotMakeups(tx, row.dojoId, fresh.trialSlotId, null);
      await tx.auditEvent.create({
        data: {
          dojoId: row.dojoId,
          entity: 'EnrollmentRequest',
          entityId: row.id,
          action: 'FAMILY_TRIAL_CANCELLED',
          summary: 'Reserva cancelada desde enlace verificado',
        },
      });
      return { ok: true };
    });
  }
}
