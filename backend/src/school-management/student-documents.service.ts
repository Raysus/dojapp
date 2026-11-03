import {
  ScopedAccessService,
  AcademicPermission,
} from '../authorization/scoped-access.service';
import { scanDocument } from '../common/document-malware';
import { safeDocumentFilename } from '../common/document-filename';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { PushService } from '../push/push.service';
import { isDemoEmail } from '../demo/demo.catalog';
import { guardianManaged, isMinor } from '../authorization/student-access';
import { nowInChile } from '../schedule/schedule.util';
import {
  schoolLock,
  staffAccess,
  studentAccess,
  validDay,
  continuityAudit,
} from './continuity-access';
import {
  StudentDocumentUploadDto,
  StudentDocumentReviewDto,
} from './continuity.dto';
const metadata = {
  id: true,
  requirementId: true,
  name: true,
  mime: true,
  size: true,
  validUntil: true,
  status: true,
  reviewNote: true,
  withdrawnAt: true,
  createdAt: true,
  updatedAt: true,
};
export async function preserveEnrollmentDocuments(
  tx: Prisma.TransactionClient,
  enrollmentId: string,
  dojoId: string,
  studentId: string,
) {
  if (
    !(await tx.enrollmentDocument.count({
      where: { enrollmentId, status: 'ACCEPTED', withdrawnAt: null },
    }))
  )
    return;
  const files = await tx.enrollmentDocument.findMany({
    where: { enrollmentId, status: 'ACCEPTED', withdrawnAt: null },
  });
  for (const f of files)
    await tx.studentDocument.upsert({
      where: { originEnrollmentDocumentId: f.id },
      create: {
        dojoId,
        studentId,
        requirementId: f.requirementId,
        originEnrollmentDocumentId: f.id,
        name: f.name,
        mime: f.mime,
        size: f.size,
        bytes: f.bytes,
        validUntil: f.validUntil,
        status: 'ACCEPTED',
        reviewNote: f.reviewNote,
        reviewedById: f.reviewedById,
        createdAt: f.createdAt,
      },
      update: {},
    });
}
@Injectable()
export class StudentDocumentsService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
    @Optional() private readonly scoped?: ScopedAccessService,
  ) {}
  onModuleInit() {
    if (process.env.JEST_WORKER_ID) return;
    this.timer = setInterval(() => void this.work().catch(() => {}), 900000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  private async access(
    tx: Prisma.TransactionClient,
    d: string,
    s: string,
    a: string,
    staff: boolean,
    write = false,
    delegated?: AcademicPermission,
  ) {
    if (staff) {
      if (delegated) {
        if (!this.scoped) throw new ForbiddenException();
        await this.scoped.assertAcademic(a, d, delegated, tx);
      } else await staffAccess(tx, d, a, true);
      if (
        !(await tx.dojoMembership.findFirst({
          where: { dojoId: d, userId: s, role: 'STUDENT' },
        }))
      )
        throw new NotFoundException('Alumno no matriculado');
    } else await studentAccess(tx, d, s, a, write);
  }
  private async data(tx: Prisma.TransactionClient, d: string, s: string) {
    const [requirements, files] = await Promise.all([
      tx.enrollmentRequirement.findMany({
        where: { dojoId: d, archivedAt: null, forStudents: true },
        orderBy: { createdAt: 'asc' },
        select: { id: true, title: true, required: true, expiryRequired: true },
      }),
      tx.studentDocument.findMany({
        where: { dojoId: d, studentId: s },
        select: metadata,
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);
    return this.states(requirements, files);
  }
  private states<
    F extends {
      requirementId: string | null;
      withdrawnAt: Date | null;
      status: string;
      validUntil: Date | null;
      createdAt?: Date;
    },
  >(
    requirements: Array<{
      id: string;
      title: string;
      required: boolean;
      expiryRequired: boolean;
    }>,
    files: F[],
  ) {
    const today = nowInChile().date,
      soon = new Date(new Date(today).getTime() + 30 * 86400000)
        .toISOString()
        .slice(0, 10);
    const states = requirements.map((r) => {
      const active = files.filter(
          (f) => !f.withdrawnAt && f.requirementId === r.id,
        ),
        accepted = active.filter(
          (f) =>
            f.status === 'ACCEPTED' && (!r.expiryRequired || !!f.validUntil),
        );
      const good = accepted
        .filter(
          (f) =>
            !f.validUntil || f.validUntil.toISOString().slice(0, 10) >= today,
        )
        .sort(
          (a, b) =>
            (b.validUntil?.getTime() ?? Infinity) -
            (a.validUntil?.getTime() ?? Infinity),
        );
      const latest = [...active].sort(
          (a, b) =>
            (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0),
        )[0],
        chosen = good[0],
        pending = active.some((f) => f.status === 'PENDING'),
        near =
          chosen?.validUntil &&
          chosen.validUntil.toISOString().slice(0, 10) <= soon;
      const state = chosen
        ? near
          ? 'EXPIRING'
          : 'CURRENT'
        : pending
          ? 'PENDING'
          : accepted.length
            ? 'EXPIRED'
            : r.required
              ? 'MISSING'
              : 'OPTIONAL';
      return {
        ...r,
        state,
        validUntil: chosen?.validUntil ?? null,
        pending,
        correction: latest?.status === 'REUPLOAD',
      };
    });
    return { requirements: states, files, today };
  }
  async list(d: string, s: string, a: string, staff = false) {
    return this.prisma.$transaction(async (tx) => {
      await this.access(tx, d, s, a, staff);
      const data = await this.data(tx, d, s);
      const actor = await tx.user.findUniqueOrThrow({
        where: { id: a },
        select: { birthDate: true, accessMode: true },
      });
      return {
        ...data,
        canUpload: !staff && (a !== s || !guardianManaged(actor)),
      };
    });
  }
  async board(d: string, a: string) {
    return this.prisma.$transaction(
      async (tx) => {
        await staffAccess(tx, d, a, true);
        const members = await tx.dojoMembership.findMany({
          where: { dojoId: d, role: 'STUDENT' },
          select: { userId: true, user: { select: { name: true } } },
          orderBy: { user: { name: 'asc' } },
        });
        const [requirements, files] = await Promise.all([
          tx.enrollmentRequirement.findMany({
            where: { dojoId: d, archivedAt: null, forStudents: true },
            select: {
              id: true,
              title: true,
              required: true,
              expiryRequired: true,
            },
          }),
          tx.studentDocument.findMany({
            where: {
              dojoId: d,
              studentId: { in: members.map((m) => m.userId) },
              withdrawnAt: null,
              status: { in: ['ACCEPTED', 'PENDING'] },
            },
            select: {
              studentId: true,
              requirementId: true,
              withdrawnAt: true,
              status: true,
              validUntil: true,
            },
          }),
        ]);
        const byStudent = new Map<string, typeof files>();
        for (const file of files) {
          const group = byStudent.get(file.studentId) ?? [];
          group.push(file);
          byStudent.set(file.studentId, group);
        }
        const items = [] as Array<{
          id: string;
          name: string;
          missing: number;
          expired: number;
          expiring: number;
          pending: number;
        }>;
        for (const m of members) {
          const data = this.states(requirements, byStudent.get(m.userId) ?? []);
          items.push({
            id: m.userId,
            name: m.user.name,
            missing: data.requirements.filter((r) => r.state === 'MISSING')
              .length,
            expired: data.requirements.filter((r) => r.state === 'EXPIRED')
              .length,
            expiring: data.requirements.filter((r) => r.state === 'EXPIRING')
              .length,
            pending: data.files.filter(
              (f) => !f.withdrawnAt && f.status === 'PENDING',
            ).length,
          });
        }
        const p = await tx.documentNoticePreference.findUnique({
          where: { dojoId_userId: { dojoId: d, userId: a } },
        });
        return { items, enabled: p?.enabled ?? false };
      },
      { timeout: 20000 },
    );
  }
  async upload(
    d: string,
    s: string,
    a: string,
    b: StudentDocumentUploadDto,
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    if (!file || !file.size || file.size > 3145728)
      throw new BadRequestException('Adjunta un PDF, JPG o PNG de hasta 3 MB');
    await this.access(this.prisma, d, s, a, false, true);
    const bytes = file.buffer,
      mime =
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
    await scanDocument(file.buffer);
    const base =
        safeDocumentFilename(file.originalname)
          .replace(/\.[^.]*$/, '')
          .slice(0, 100) || 'documento',
      name =
        base +
        (mime === 'application/pdf'
          ? '.pdf'
          : mime === 'image/png'
            ? '.png'
            : '.jpg');
    const until = b.validUntil ? validDay(b.validUntil, true) : null;
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, d);
      await this.access(tx, d, s, a, false, true);
      const requirement = await tx.enrollmentRequirement.findFirst({
        where: {
          id: b.requirementId,
          dojoId: d,
          archivedAt: null,
          forStudents: true,
        },
      });
      if (!requirement)
        throw new ConflictException('El requisito ya no está disponible');
      if (requirement.expiryRequired && !until)
        throw new BadRequestException('Indica la fecha de vencimiento');
      if (
        (await tx.studentDocument.count({
          where: { dojoId: d, studentId: s },
        })) >= 200
      )
        throw new ConflictException(
          'Contacta a la escuela para revisar el archivo documental antes de seguir adjuntando',
        );
      if (
        await tx.studentDocument.count({
          where: {
            dojoId: d,
            studentId: s,
            requirementId: b.requirementId,
            withdrawnAt: null,
            status: 'PENDING',
          },
        })
      )
        throw new ConflictException(
          'Ya hay un archivo pendiente para este requisito. Retíralo antes de reemplazarlo.',
        );
      const row = await tx.studentDocument.create({
        data: {
          dojoId: d,
          studentId: s,
          requirementId: requirement.id,
          name,
          mime,
          size: file.size,
          bytes: new Uint8Array(bytes),
          validUntil: until,
          uploadedById: a,
        },
        select: metadata,
      });
      await continuityAudit(
        tx,
        d,
        a,
        'StudentDocument',
        row.id,
        'STUDENT_DOCUMENT_UPLOADED',
        'Documento adjuntado para revisión',
      );
      return row;
    });
  }
  async withdraw(d: string, s: string, a: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, d);
      await this.access(tx, d, s, a, false, true);
      if (
        !(
          await tx.studentDocument.updateMany({
            where: { id, dojoId: d, studentId: s, withdrawnAt: null },
            data: { withdrawnAt: new Date() },
          })
        ).count
      )
        throw new NotFoundException();
      await continuityAudit(
        tx,
        d,
        a,
        'StudentDocument',
        id,
        'STUDENT_DOCUMENT_WITHDRAWN',
        'Documento retirado por su responsable',
      );
      return { ok: true };
    });
  }
  async download(
    d: string,
    s: string,
    a: string,
    id: string,
    staff = false,
    delegated = false,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await this.access(
          tx,
          d,
          s,
          a,
          staff,
          false,
          delegated ? 'documents.download' : undefined,
        );
        const f = await tx.studentDocument.findFirst({
          where: { id, dojoId: d, studentId: s, withdrawnAt: null },
        });
        if (!f) throw new NotFoundException();
        await scanDocument(Buffer.from(f.bytes));
        return f;
      },
      { timeout: 20000 },
    );
  }
  async review(
    d: string,
    s: string,
    a: string,
    id: string,
    b: StudentDocumentReviewDto,
    delegated = false,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, d);
      await this.access(
        tx,
        d,
        s,
        a,
        true,
        false,
        delegated ? 'documents.review' : undefined,
      );
      const f = await tx.studentDocument.findFirst({
        where: { id, dojoId: d, studentId: s, withdrawnAt: null },
      });
      if (!f) throw new NotFoundException();
      if (!['PENDING', 'REUPLOAD'].includes(f.status))
        throw new ConflictException('Esta versión ya fue revisada');
      if (f.updatedAt.toISOString() !== b.expectedUpdatedAt)
        throw new ConflictException(
          'El archivo cambió. Actualiza antes de revisar.',
        );
      if (b.status === 'REUPLOAD' && b.note.trim().length < 3)
        throw new BadRequestException('Explica qué debe corregir la familia');
      if (b.status === 'ACCEPTED') {
        const q = f.requirementId
          ? await tx.enrollmentRequirement.findFirst({
              where: { id: f.requirementId, dojoId: d },
            })
          : null;
        if (
          (f.validUntil &&
            f.validUntil.toISOString().slice(0, 10) < nowInChile().date) ||
          (q?.expiryRequired && !f.validUntil)
        )
          throw new ConflictException(
            'Se requiere un documento vigente con fecha de vencimiento cuando corresponda',
          );
        if (f.requirementId)
          await tx.studentDocument.updateMany({
            where: {
              dojoId: d,
              studentId: s,
              requirementId: f.requirementId,
              id: { not: id },
              status: 'ACCEPTED',
              withdrawnAt: null,
            },
            data: { status: 'SUPERSEDED' },
          });
      }
      await tx.studentDocument.update({
        where: { id },
        data: { status: b.status, reviewNote: b.note.trim(), reviewedById: a },
      });
      await continuityAudit(
        tx,
        d,
        a,
        'StudentDocument',
        id,
        'STUDENT_DOCUMENT_REVIEWED',
        `Revisión documental: ${b.status}`,
      );
      return { ok: true };
    });
  }
  async scope(d: string, a: string, id: string, enabled: boolean) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, d);
      await staffAccess(tx, d, a, true);
      if (
        !(
          await tx.enrollmentRequirement.updateMany({
            where: { id, dojoId: d, archivedAt: null },
            data: { forStudents: enabled },
          })
        ).count
      )
        throw new NotFoundException();
      await continuityAudit(
        tx,
        d,
        a,
        'EnrollmentRequirement',
        id,
        'STUDENT_REQUIREMENT_CHANGED',
        enabled
          ? 'Requisito habilitado para alumnos matriculados'
          : 'Requisito retirado del seguimiento de matriculados',
      );
      return { ok: true };
    });
  }
  async preference(d: string, a: string, enabled?: boolean) {
    return this.prisma.$transaction(async (tx) => {
      const staff = await tx.dojoMembership.findUnique({
        where: { userId_dojoId: { dojoId: d, userId: a } },
      });
      const actor = await tx.user.findUniqueOrThrow({
        where: { id: a },
        select: { birthDate: true, accessMode: true },
      });
      const guardian =
        !isMinor(actor.birthDate) &&
        (await tx.guardianLink.count({
          where: {
            dojoId: d,
            guardianId: a,
            student: {
              dojoMemberships: { some: { dojoId: d, role: 'STUDENT' } },
            },
          },
        }));
      if (
        staff?.role !== 'PROFESSOR' &&
        !(staff?.role === 'STUDENT' && !guardianManaged(actor)) &&
        !guardian
      )
        throw new ForbiddenException();
      if (enabled !== undefined)
        await tx.documentNoticePreference.upsert({
          where: { dojoId_userId: { dojoId: d, userId: a } },
          create: { dojoId: d, userId: a, enabled },
          update: { enabled },
        });
      return {
        enabled:
          (
            await tx.documentNoticePreference.findUnique({
              where: { dojoId_userId: { dojoId: d, userId: a } },
            })
          )?.enabled ?? false,
      };
    });
  }
  private async work() {
    const clock = nowInChile();
    if (this.running || clock.time < '09:00' || clock.time >= '10:00') return;
    this.running = true;
    try {
      const prefs = await this.prisma.documentNoticePreference.findMany({
        where: { enabled: true },
      });
      for (const p of prefs) {
        try {
          const user = await this.prisma.user.findUnique({
            where: { id: p.userId },
            select: { email: true, birthDate: true, accessMode: true },
          });
          if (!user || isDemoEmail(user.email)) continue;
          const m = await this.prisma.dojoMembership.findUnique({
            where: { userId_dojoId: { dojoId: p.dojoId, userId: p.userId } },
          });
          let needed = false,
            url = '/';
          if (m?.role === 'PROFESSOR') {
            const b = await this.board(p.dojoId, p.userId);
            needed = b.items.some(
              (i) => i.missing || i.expired || i.expiring || i.pending,
            );
            url = `/dojos/${p.dojoId}/gestion/documentos`;
          } else {
            const links = !isMinor(user.birthDate)
              ? await this.prisma.guardianLink.findMany({
                  where: {
                    dojoId: p.dojoId,
                    guardianId: p.userId,
                    student: {
                      dojoMemberships: {
                        some: { dojoId: p.dojoId, role: 'STUDENT' },
                      },
                    },
                  },
                  select: { studentId: true },
                })
              : [];
            const ids = [
              ...new Set([
                ...links.map((l) => l.studentId),
                ...(m?.role === 'STUDENT' && !guardianManaged(user)
                  ? [p.userId]
                  : []),
              ]),
            ];
            let firstDueStudent: string | undefined;
            for (const id of ids) {
              let data: Awaited<ReturnType<StudentDocumentsService['list']>>;
              try {
                data = await this.list(p.dojoId, id, p.userId);
              } catch (error) {
                if (
                  error instanceof ForbiddenException ||
                  error instanceof NotFoundException
                )
                  continue;
                throw error;
              }
              if (
                data.requirements.some(
                  (r) =>
                    ['MISSING', 'EXPIRED', 'EXPIRING'].includes(r.state) ||
                    r.correction,
                )
              ) {
                needed = true;
                firstDueStudent ??= id;
              }
            }
            url = links.some((l) => l.studentId === firstDueStudent)
              ? `/familia?hijo=${firstDueStudent}&dojo=${p.dojoId}&ver=documentos`
              : '/student/gestiones?ver=documentos';
          }
          if (needed && (await this.preference(p.dojoId, p.userId)).enabled)
            await this.push.notifyDocumentRenewals(
              p.userId,
              `documents:${p.dojoId}:${p.userId}:${clock.date}`,
              url,
            );
        } catch {
          /* Revalidate and retry on a later tick; never expose document details externally. */
        }
      }
    } finally {
      this.running = false;
    }
  }
}
