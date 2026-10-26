import { scanDocument } from '../common/document-malware';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { safeDocumentFilename } from '../common/document-filename';
import { PrismaService } from '../prisma/prisma.service';
import {
  InstructorCredentialsQueryDto,
  ReviewInstructorCredentialDto,
  UpdateInstructorCredentialDto,
} from './dto/instructor-credential.dto';

export const INSTRUCTOR_CREDENTIAL_MAX_BYTES = 3 * 1024 * 1024;

const metadata = {
  userId: true,
  grade: true,
  discipline: true,
  awardingBody: true,
  status: true,
  version: true,
  documentName: true,
  documentMime: true,
  documentSize: true,
  documentUploadedAt: true,
  reviewNote: true,
  reviewedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.InstructorCredentialSelect;

type CredentialMetadata = Prisma.InstructorCredentialGetPayload<{
  select: typeof metadata;
}>;

function credentialView(row: CredentialMetadata | null) {
  if (!row) return null;
  const { documentName, documentMime, documentSize, documentUploadedAt } = row;
  return {
    grade: row.grade,
    discipline: row.discipline,
    awardingBody: row.awardingBody,
    status: row.status,
    version: row.version,
    reviewNote: row.reviewNote,
    reviewedAt: row.reviewedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    document:
      documentName && documentMime && documentSize && documentUploadedAt
        ? {
            name: documentName,
            mime: documentMime,
            size: documentSize,
            uploadedAt: documentUploadedAt,
          }
        : null,
  };
}

function normalizedText(value: string | undefined) {
  const text = value?.trim().replace(/\s+/gu, ' ') ?? '';
  if (
    Array.from(text).some((character) => {
      const code = character.charCodeAt(0);
      return (
        code < 32 ||
        code === 127 ||
        (code >= 0x202a && code <= 0x202e) ||
        (code >= 0x2066 && code <= 0x2069)
      );
    })
  ) {
    throw new BadRequestException('El texto contiene caracteres no válidos');
  }
  return text || null;
}

function parseEvidence(file?: {
  buffer: Buffer;
  size: number;
  originalname: string;
}) {
  if (
    !file ||
    !file.size ||
    file.size > INSTRUCTOR_CREDENTIAL_MAX_BYTES ||
    file.buffer.length !== file.size
  ) {
    throw new BadRequestException('Adjunta un PDF, JPG o PNG de hasta 3 MB');
  }
  const bytes = file.buffer;
  const mime =
    bytes.subarray(0, 5).toString('ascii') === '%PDF-'
      ? 'application/pdf'
      : bytes
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        ? 'image/png'
        : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
          ? 'image/jpeg'
          : null;
  if (!mime) {
    throw new BadRequestException(
      'El archivo debe ser un PDF, JPG o PNG válido',
    );
  }
  const base =
    safeDocumentFilename(file.originalname)
      .replace(/\.[^.]*$/, '')
      .trim()
      .slice(0, 100) || 'acreditacion';
  const name = `${base}${mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : '.jpg'}`;
  return { name, mime, size: bytes.length, bytes: new Uint8Array(bytes) };
}

@Injectable()
export class InstructorCredentialsService {
  constructor(private readonly prisma: PrismaService) {}

  private async teacherAccess(tx: Prisma.TransactionClient, userId: string) {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        dojoMemberships: {
          where: { role: { in: ['PROFESSOR', 'INSTRUCTOR'] } },
          select: { dojoId: true },
          take: 1,
        },
      },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return user.role === 'PROFESSOR' || user.dojoMemberships.length > 0;
  }

  private async assertTeacher(tx: Prisma.TransactionClient, userId: string) {
    if (!(await this.teacherAccess(tx, userId))) {
      throw new ForbiddenException(
        'La acreditación docente está disponible para profesores e instructores',
      );
    }
  }

  private async assertAdmin(tx: Prisma.TransactionClient, actorId: string) {
    const actor = await tx.user.findUnique({
      where: { id: actorId },
      select: { role: true },
    });
    if (actor?.role !== 'ADMIN')
      throw new ForbiddenException('No tienes permisos');
  }

  /** The owner row serializes the first declaration as well as edits and reviews. */
  private async lock(tx: Prisma.TransactionClient, userId: string) {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  }

  private assertVersion(
    current: CredentialMetadata | null,
    expected: string | null | undefined,
  ) {
    if ((current?.version ?? null) !== (expected ?? null)) {
      throw new ConflictException(
        'La acreditación cambió. Actualiza la información antes de continuar.',
      );
    }
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actorId: string,
    action: string,
    row: CredentialMetadata,
    extra: Record<string, string> = {},
  ) {
    await tx.instructorCredentialEvent.create({
      data: {
        userId: row.userId,
        actorId,
        action,
        detail: {
          version: row.version,
          grade: row.grade,
          discipline: row.discipline,
          awardingBody: row.awardingBody,
          status: row.status,
          documentName: row.documentName,
          documentMime: row.documentMime,
          documentSize: row.documentSize,
          reviewNote: row.reviewNote,
          ...extra,
        },
      },
    });
  }

  async getOwn(userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const canManage = await this.teacherAccess(tx, userId);
      if (!canManage) return { credential: null, canManage: false };
      const row = await tx.instructorCredential.findUnique({
        where: { userId },
        select: metadata,
      });
      return { credential: credentialView(row), canManage };
    });
  }

  async saveOwn(userId: string, dto: UpdateInstructorCredentialDto) {
    const grade = normalizedText(dto.grade);
    if (!grade || grade.length < 2) {
      throw new BadRequestException(
        'Indica el grado del profesor o instructor',
      );
    }
    const discipline = normalizedText(dto.discipline);
    const awardingBody = normalizedText(dto.awardingBody);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, userId);
      await this.assertTeacher(tx, userId);
      const current = await tx.instructorCredential.findUnique({
        where: { userId },
        select: metadata,
      });
      this.assertVersion(current, dto.expectedVersion);
      if (
        current &&
        current.grade === grade &&
        current.discipline === discipline &&
        current.awardingBody === awardingBody
      ) {
        return { credential: credentialView(current), canManage: true };
      }
      const data = {
        grade,
        discipline,
        awardingBody,
        status: current?.documentName
          ? ('PENDING' as const)
          : ('DECLARED' as const),
        version: randomUUID(),
        reviewNote: null,
        reviewedAt: null,
        reviewedById: null,
      };
      const row = await tx.instructorCredential.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
        select: metadata,
      });
      await this.audit(tx, userId, 'DECLARATION_SAVED', row);
      return { credential: credentialView(row), canManage: true };
    });
  }

  async uploadOwn(
    userId: string,
    expectedVersion: string,
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    const evidence = parseEvidence(file);
    await this.assertTeacher(this.prisma, userId);
    await scanDocument(Buffer.from(evidence.bytes));
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, userId);
      await this.assertTeacher(tx, userId);
      const current = await tx.instructorCredential.findUnique({
        where: { userId },
        select: metadata,
      });
      this.assertVersion(current, expectedVersion);
      if (!current) {
        throw new BadRequestException(
          'Guarda el grado antes de adjuntar el respaldo',
        );
      }
      const row = await tx.instructorCredential.update({
        where: { userId },
        data: {
          documentName: evidence.name,
          documentMime: evidence.mime,
          documentSize: evidence.size,
          documentBytes: evidence.bytes,
          documentUploadedAt: new Date(),
          status: 'PENDING',
          version: randomUUID(),
          reviewNote: null,
          reviewedAt: null,
          reviewedById: null,
        },
        select: metadata,
      });
      await this.audit(tx, userId, 'EVIDENCE_UPLOADED', row, {
        sha256: createHash('sha256').update(evidence.bytes).digest('hex'),
      });
      return { credential: credentialView(row), canManage: true };
    });
  }

  async removeOwnDocument(userId: string, expectedVersion: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, userId);
      await this.assertTeacher(tx, userId);
      const current = await tx.instructorCredential.findUnique({
        where: { userId },
        select: metadata,
      });
      this.assertVersion(current, expectedVersion);
      if (!current?.documentName)
        throw new NotFoundException('No hay un respaldo adjunto');
      const row = await tx.instructorCredential.update({
        where: { userId },
        data: {
          documentName: null,
          documentMime: null,
          documentSize: null,
          documentBytes: null,
          documentUploadedAt: null,
          status: 'DECLARED',
          version: randomUUID(),
          reviewNote: null,
          reviewedAt: null,
          reviewedById: null,
        },
        select: metadata,
      });
      await this.audit(tx, userId, 'EVIDENCE_REMOVED', row);
      return { credential: credentialView(row), canManage: true };
    });
  }

  async downloadOwn(userId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        await this.assertTeacher(tx, userId);
        return this.document(tx, userId);
      },
      { timeout: 20000 },
    );
  }

  private async document(tx: Prisma.TransactionClient, userId: string) {
    const row = await tx.instructorCredential.findUnique({
      where: { userId },
      select: { documentName: true, documentMime: true, documentBytes: true },
    });
    if (!row?.documentName || !row.documentMime || !row.documentBytes) {
      throw new NotFoundException('No hay un respaldo adjunto');
    }
    await scanDocument(Buffer.from(row.documentBytes));
    return {
      name: row.documentName,
      mime: row.documentMime,
      bytes: row.documentBytes,
    };
  }

  async listForAdmin(actorId: string, query: InstructorCredentialsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 100;
    return this.prisma.$transaction(async (tx) => {
      await this.assertAdmin(tx, actorId);
      const where: Prisma.InstructorCredentialWhereInput = query.status
        ? { status: query.status }
        : {};
      const [rows, total] = await Promise.all([
        tx.instructorCredential.findMany({
          where,
          select: {
            ...metadata,
            user: { select: { id: true, name: true, email: true } },
          },
          orderBy: [{ updatedAt: 'desc' }, { userId: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.instructorCredential.count({ where }),
      ]);
      return {
        items: rows.map(({ user, ...row }) => ({
          user,
          ...credentialView(row)!,
        })),
        total,
        page,
        pageSize,
      };
    });
  }

  private async adminDetail(tx: Prisma.TransactionClient, userId: string) {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    const row = await tx.instructorCredential.findUnique({
      where: { userId },
      select: metadata,
    });
    return { user, credential: credentialView(row) };
  }

  async getForAdmin(actorId: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertAdmin(tx, actorId);
      return this.adminDetail(tx, userId);
    });
  }

  async downloadForAdmin(actorId: string, userId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        await this.assertAdmin(tx, actorId);
        return this.document(tx, userId);
      },
      { timeout: 20000 },
    );
  }

  async review(
    actorId: string,
    userId: string,
    dto: ReviewInstructorCredentialDto,
  ) {
    const note = normalizedText(dto.note);
    if (!note || note.length < 3) {
      throw new BadRequestException(
        'Escribe una observación de al menos 3 caracteres para registrar el resultado',
      );
    }
    if (actorId === userId) {
      throw new ForbiddenException(
        'La acreditación debe revisarla otro administrador',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, userId);
      await this.assertAdmin(tx, actorId);
      const current = await tx.instructorCredential.findUnique({
        where: { userId },
        select: metadata,
      });
      this.assertVersion(current, dto.expectedVersion);
      if (!current)
        throw new NotFoundException('No hay una acreditación para revisar');
      if (!['PENDING', 'REUPLOAD'].includes(current.status)) {
        throw new ConflictException(
          'Esta versión no tiene una revisión pendiente',
        );
      }
      if (!current.documentName) {
        throw new BadRequestException(
          'Se requiere un respaldo para verificar el grado',
        );
      }
      const row = await tx.instructorCredential.update({
        where: { userId },
        data: {
          status: dto.status,
          reviewNote: note,
          reviewedAt: new Date(),
          reviewedById: actorId,
          version: randomUUID(),
        },
        select: metadata,
      });
      await this.audit(tx, actorId, 'CREDENTIAL_REVIEWED', row);
      return this.adminDetail(tx, userId);
    });
  }
}
