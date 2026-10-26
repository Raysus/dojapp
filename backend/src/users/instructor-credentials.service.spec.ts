import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import {
  type InstructorCredential,
  type InstructorCredentialEvent,
  type Prisma,
  UserRole,
} from '@prisma/client';
import { validate } from 'class-validator';
import type { Response } from 'express';
import { matching } from '../../test/matchers';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ROLES_KEY } from '../authorization/decorators/roles.decorator';
import { RolesGuard } from '../authorization/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewInstructorCredentialDto } from './dto/instructor-credential.dto';
import {
  AdminInstructorCredentialsController,
  InstructorCredentialsController,
} from './instructor-credentials.controller';
import {
  INSTRUCTOR_CREDENTIAL_MAX_BYTES,
  InstructorCredentialsService,
} from './instructor-credentials.service';

const OWNER = '10000000-0000-4000-8000-000000000001';
const ADMIN = '10000000-0000-4000-8000-000000000002';
const VERSION = '20000000-0000-4000-8000-000000000001';
const NOW = new Date('2026-10-24T12:00:00Z');
const PDF = Buffer.from('%PDF-1.7\nprivate evidence');
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
const JPEG = Buffer.from([255, 216, 255, 224, 0, 16]);

function credential(
  overrides: Partial<InstructorCredential> = {},
): InstructorCredential {
  return {
    userId: OWNER,
    grade: '3.er Dan',
    discipline: 'Karate Shotokan',
    awardingBody: 'Federación de ejemplo',
    status: 'PENDING',
    version: VERSION,
    documentName: 'certificado.pdf',
    documentMime: 'application/pdf',
    documentSize: PDF.length,
    documentBytes: new Uint8Array(PDF),
    documentUploadedAt: NOW,
    reviewNote: null,
    reviewedAt: null,
    reviewedById: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function noDocument(): Partial<InstructorCredential> {
  return {
    status: 'DECLARED',
    documentName: null,
    documentMime: null,
    documentSize: null,
    documentBytes: null,
    documentUploadedAt: null,
  };
}

function upload(buffer: Buffer = PDF, originalname = 'certificado.pdf') {
  return { buffer, size: buffer.length, originalname };
}

type UserView = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  dojoMemberships: Array<{ dojoId: string }>;
};
type TransactionWork = (tx: Prisma.TransactionClient) => Promise<unknown>;

function createPrismaMock() {
  const tx = {
    user: {
      findUnique: jest.fn<
        Promise<UserView | null>,
        [Prisma.UserFindUniqueArgs]
      >(),
    },
    instructorCredential: {
      findUnique: jest.fn<
        Promise<InstructorCredential | null>,
        [Prisma.InstructorCredentialFindUniqueArgs]
      >(),
      findMany: jest.fn<
        Promise<Array<InstructorCredential & { user: UserView }>>,
        [Prisma.InstructorCredentialFindManyArgs]
      >(),
      count: jest.fn<Promise<number>, [Prisma.InstructorCredentialCountArgs]>(),
      upsert: jest.fn<
        Promise<InstructorCredential>,
        [Prisma.InstructorCredentialUpsertArgs]
      >(),
      update: jest.fn<
        Promise<InstructorCredential>,
        [Prisma.InstructorCredentialUpdateArgs]
      >(),
    },
    instructorCredentialEvent: {
      create: jest.fn<
        Promise<InstructorCredentialEvent>,
        [Prisma.InstructorCredentialEventCreateArgs]
      >(),
    },
    $queryRaw: jest.fn<Promise<Array<{ id: string }>>, unknown[]>(),
  };
  const $transaction = jest.fn<Promise<unknown>, [TransactionWork]>();
  $transaction.mockImplementation((work) =>
    work(tx as unknown as Prisma.TransactionClient),
  );
  return { tx, user: tx.user, $transaction };
}

describe('Instructor credentials: private evidence and review lifecycle', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let service: InstructorCredentialsService;

  beforeEach(() => {
    prisma = createPrismaMock();
    prisma.tx.user.findUnique.mockImplementation(({ where }) =>
      Promise.resolve({
        id: where.id ?? OWNER,
        name: 'Profesor de ejemplo',
        email: 'profesor@example.com',
        role: where.id === ADMIN ? UserRole.ADMIN : UserRole.PROFESSOR,
        dojoMemberships: [],
      }),
    );
    prisma.tx.instructorCredential.findUnique.mockResolvedValue(credential());
    prisma.tx.instructorCredential.findMany.mockResolvedValue([]);
    prisma.tx.instructorCredential.count.mockResolvedValue(0);
    prisma.tx.instructorCredential.upsert.mockResolvedValue(credential());
    prisma.tx.instructorCredential.update.mockResolvedValue(credential());
    prisma.tx.$queryRaw.mockResolvedValue([{ id: OWNER }]);
    prisma.tx.instructorCredentialEvent.create.mockResolvedValue({
      id: 'event',
      userId: OWNER,
      actorId: OWNER,
      action: 'DECLARATION_SAVED',
      detail: {},
      createdAt: NOW,
    });
    service = new InstructorCredentialsService({
      user: prisma.user,
      $transaction: prisma.$transaction,
    } as unknown as PrismaService);
  });

  describe('owner access and declaration', () => {
    it('returns only the owner metadata without bytes or reviewer identity', async () => {
      const result = await service.getOwn(OWNER);
      expect(result.canManage).toBe(true);
      expect(result.credential).toMatchObject({
        grade: '3.er Dan',
        document: { name: 'certificado.pdf', size: PDF.length },
      });
      expect(result.credential).not.toHaveProperty('documentBytes');
      expect(result.credential).not.toHaveProperty('reviewedById');
      expect(prisma.tx.instructorCredential.findUnique).toHaveBeenCalledWith(
        matching.objectContaining({ where: { userId: OWNER } }),
      );
      const query = prisma.tx.instructorCredential.findUnique.mock.calls[0][0];
      expect(query.select).not.toHaveProperty('documentBytes');
    });

    it('permits a school instructor even when the global role is STUDENT', async () => {
      prisma.tx.user.findUnique.mockResolvedValue({
        id: OWNER,
        name: 'Instructor',
        email: 'instructor@example.com',
        role: UserRole.STUDENT,
        dojoMemberships: [{ dojoId: 'school' }],
      });
      expect((await service.getOwn(OWNER)).canManage).toBe(true);
      expect(prisma.tx.user.findUnique).toHaveBeenCalledWith(
        matching.objectContaining({
          select: matching.objectContaining({
            dojoMemberships: {
              where: { role: { in: ['PROFESSOR', 'INSTRUCTOR'] } },
              select: { dojoId: true },
              take: 1,
            },
          }),
        }),
      );
    });

    it('does not expose credentials to a non-teaching account', async () => {
      prisma.tx.user.findUnique.mockResolvedValue({
        id: OWNER,
        name: 'Alumno',
        email: 'alumno@example.com',
        role: UserRole.STUDENT,
        dojoMemberships: [],
      });
      await expect(service.getOwn(OWNER)).resolves.toEqual({
        credential: null,
        canManage: false,
      });
      expect(prisma.tx.instructorCredential.findUnique).not.toHaveBeenCalled();
      await expect(
        service.saveOwn(OWNER, { grade: '1.er Dan', expectedVersion: VERSION }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.downloadOwn(OWNER)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.tx.instructorCredential.upsert).not.toHaveBeenCalled();
    });

    it('reports a missing owner and a teacher without a declaration', async () => {
      prisma.tx.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.getOwn(OWNER)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      prisma.tx.instructorCredential.findUnique.mockResolvedValue(null);
      await expect(service.getOwn(OWNER)).resolves.toEqual({
        credential: null,
        canManage: true,
      });
    });

    it('creates a normalized declaration without inventing verification', async () => {
      prisma.tx.instructorCredential.findUnique.mockResolvedValue(null);
      prisma.tx.instructorCredential.upsert.mockResolvedValue(
        credential(noDocument()),
      );
      const result = await service.saveOwn(OWNER, {
        grade: '  3.er   Dan  ',
        discipline: ' Karate   Shotokan ',
        awardingBody: '',
      });
      expect(result.credential?.document).toBeNull();
      expect(prisma.tx.instructorCredential.upsert).toHaveBeenCalledWith(
        matching.objectContaining({
          where: { userId: OWNER },
          create: matching.objectContaining({
            userId: OWNER,
            grade: '3.er Dan',
            discipline: 'Karate Shotokan',
            awardingBody: null,
            status: 'DECLARED',
            reviewNote: null,
            reviewedAt: null,
            reviewedById: null,
          }),
        }),
      );
      expect(prisma.tx.instructorCredentialEvent.create).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({
            userId: OWNER,
            actorId: OWNER,
            action: 'DECLARATION_SAVED',
          }),
        }),
      );
    });

    it('preserves a completed review when the declaration did not change', async () => {
      prisma.tx.instructorCredential.findUnique.mockResolvedValue(
        credential({ status: 'VERIFIED' }),
      );
      const result = await service.saveOwn(OWNER, {
        grade: '3.er Dan',
        discipline: 'Karate Shotokan',
        awardingBody: 'Federación de ejemplo',
        expectedVersion: VERSION,
      });
      expect(result.credential?.status).toBe('VERIFIED');
      expect(prisma.tx.instructorCredential.upsert).not.toHaveBeenCalled();
      expect(prisma.tx.instructorCredentialEvent.create).not.toHaveBeenCalled();
    });

    it('resets the review when the declared grade changes', async () => {
      prisma.tx.instructorCredential.findUnique.mockResolvedValue(
        credential({ status: 'VERIFIED', reviewedById: ADMIN }),
      );
      await service.saveOwn(OWNER, {
        grade: '4.º Dan',
        expectedVersion: VERSION,
      });
      expect(prisma.tx.instructorCredential.upsert).toHaveBeenCalledWith(
        matching.objectContaining({
          update: matching.objectContaining({
            grade: '4.º Dan',
            status: 'PENDING',
            reviewNote: null,
            reviewedAt: null,
            reviewedById: null,
            version: matching.any(String),
          }),
        }),
      );
    });

    it.each(['', ' ', 'D', '3.er\u202eDan', 'Dan\u0000'])(
      'rejects invalid declaration text %j',
      async (grade) => {
        await expect(service.saveOwn(OWNER, { grade })).rejects.toBeInstanceOf(
          BadRequestException,
        );
        expect(prisma.$transaction).not.toHaveBeenCalled();
      },
    );

    it('returns conflict 409 for a stale declaration version', async () => {
      await expect(
        service.saveOwn(OWNER, { grade: '4.º Dan', expectedVersion: ADMIN }),
      ).rejects.toMatchObject({ status: 409 });
      expect(prisma.tx.instructorCredential.upsert).not.toHaveBeenCalled();
    });
  });

  describe('private files', () => {
    it.each<[string, Buffer, string, string]>([
      ['PDF', PDF, 'application/pdf', '.pdf'],
      ['PNG', PNG, 'image/png', '.png'],
      ['JPEG', JPEG, 'image/jpeg', '.jpg'],
    ])(
      'detects %s from its signature and resets review',
      async (_, bytes, mime, extension) => {
        const buffer = bytes;
        await service.uploadOwn(
          OWNER,
          VERSION,
          upload(buffer, '../certificado\u202e.exe'),
        );
        const data =
          prisma.tx.instructorCredential.update.mock.calls[0][0].data;
        expect(data).toMatchObject({
          documentMime: mime,
          documentSize: buffer.length,
          documentBytes: new Uint8Array(buffer),
          documentUploadedAt: matching.any(Date),
          status: 'PENDING',
          reviewNote: null,
          reviewedAt: null,
          reviewedById: null,
          version: matching.any(String),
        });
        expect(data.documentName).toEqual(
          matching.stringMatching(new RegExp(`${extension}$`)),
        );
        expect(data.documentName).not.toEqual(
          matching.stringMatching(/[/\\\u202e]/u),
        );
        expect(prisma.tx.instructorCredentialEvent.create).toHaveBeenCalledWith(
          matching.objectContaining({
            data: matching.objectContaining({
              action: 'EVIDENCE_UPLOADED',
              detail: matching.objectContaining({
                sha256: matching.stringMatching(/^[a-f0-9]{64}$/),
              }),
            }),
          }),
        );
      },
    );

    it.each<[string, ReturnType<typeof upload> | undefined]>([
      ['missing file', undefined],
      ['empty file', upload(Buffer.alloc(0))],
      ['HTML disguised as PDF', upload(Buffer.from('<html>unsafe</html>'))],
      ['incorrect size', { ...upload(), size: PDF.length + 1 }],
      ['over 3 MB', { ...upload(), size: INSTRUCTOR_CREDENTIAL_MAX_BYTES + 1 }],
    ])('rejects %s before a database mutation', async (_, file) => {
      await expect(
        service.uploadOwn(OWNER, VERSION, file),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('requires the current version when replacing or removing evidence', async () => {
      await expect(
        service.uploadOwn(OWNER, ADMIN, upload()),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        service.removeOwnDocument(OWNER, ADMIN),
      ).rejects.toMatchObject({
        status: 409,
      });
      expect(prisma.tx.instructorCredential.update).not.toHaveBeenCalled();
    });

    it('removes evidence and returns to declared without a previous review', async () => {
      prisma.tx.instructorCredential.update.mockResolvedValue(
        credential(noDocument()),
      );
      const result = await service.removeOwnDocument(OWNER, VERSION);
      expect(result.credential?.document).toBeNull();
      expect(prisma.tx.instructorCredential.update).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({
            ...noDocument(),
            reviewNote: null,
            reviewedAt: null,
            reviewedById: null,
            version: matching.any(String),
          }),
        }),
      );
      expect(prisma.tx.instructorCredentialEvent.create).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({ action: 'EVIDENCE_REMOVED' }),
        }),
      );
    });

    it('downloads only the owner document and returns 404 for missing files', async () => {
      await expect(service.downloadOwn(OWNER)).resolves.toEqual({
        name: 'certificado.pdf',
        mime: 'application/pdf',
        bytes: new Uint8Array(PDF),
      });
      prisma.tx.instructorCredential.findUnique.mockResolvedValue(
        credential(noDocument()),
      );
      await expect(service.downloadOwn(OWNER)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(
        service.removeOwnDocument(OWNER, VERSION),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('administrative review', () => {
    it('lists metadata with filtering and pagination but never selects bytes', async () => {
      prisma.tx.instructorCredential.findMany.mockResolvedValue([
        {
          ...credential(),
          user: {
            id: OWNER,
            name: 'Profesor',
            email: 'profesor@example.com',
            role: UserRole.PROFESSOR,
            dojoMemberships: [],
          },
        },
      ]);
      prisma.tx.instructorCredential.count.mockResolvedValue(26);
      const result = await service.listForAdmin(ADMIN, {
        status: 'PENDING',
        page: 2,
        pageSize: 25,
      });
      expect(result).toMatchObject({ total: 26, page: 2, pageSize: 25 });
      expect(result.items[0]).not.toHaveProperty('documentBytes');
      expect(prisma.tx.instructorCredential.findMany).toHaveBeenCalledWith(
        matching.objectContaining({
          where: { status: 'PENDING' },
          skip: 25,
          take: 25,
        }),
      );
      const query = prisma.tx.instructorCredential.findMany.mock.calls[0][0];
      expect(query.select).not.toHaveProperty('documentBytes');
    });

    it('uses default pagination and allows ADMIN to download private evidence', async () => {
      await expect(service.listForAdmin(ADMIN, {})).resolves.toMatchObject({
        page: 1,
        pageSize: 100,
      });
      await expect(
        service.downloadForAdmin(ADMIN, OWNER),
      ).resolves.toMatchObject({ bytes: new Uint8Array(PDF) });
      await expect(service.getForAdmin(ADMIN, OWNER)).resolves.toMatchObject({
        user: { id: OWNER },
        credential: { grade: '3.er Dan' },
      });
    });

    it('rejects a professor from every administrative operation', async () => {
      await expect(service.listForAdmin(OWNER, {})).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.getForAdmin(OWNER, ADMIN)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(
        service.downloadForAdmin(OWNER, ADMIN),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.review(OWNER, ADMIN, {
          status: 'VERIFIED',
          expectedVersion: VERSION,
          note: 'Validado',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.tx.instructorCredential.update).not.toHaveBeenCalled();
    });

    it('does not allow an administrator to approve their own credential', async () => {
      await expect(
        service.review(ADMIN, ADMIN, {
          status: 'VERIFIED',
          expectedVersion: VERSION,
          note: 'Validado',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it.each(['VERIFIED', 'REUPLOAD'] as const)(
      'requires a normalized minimum note for %s',
      async (status) => {
        for (const note of ['', '   ', 'ab', ' a  ']) {
          await expect(
            service.review(ADMIN, OWNER, {
              status,
              expectedVersion: VERSION,
              note,
            }),
          ).rejects.toBeInstanceOf(BadRequestException);
        }
        expect(prisma.$transaction).not.toHaveBeenCalled();
      },
    );

    it.each(['VERIFIED', 'REUPLOAD'] as const)(
      'records %s, reviewer and normalized note with an audit event',
      async (status) => {
        await service.review(ADMIN, OWNER, {
          status,
          expectedVersion: VERSION,
          note: '  Documento   revisado  ',
        });
        expect(prisma.tx.instructorCredential.update).toHaveBeenCalledWith(
          matching.objectContaining({
            data: {
              status,
              reviewNote: 'Documento revisado',
              reviewedAt: matching.any(Date),
              reviewedById: ADMIN,
              version: matching.any(String),
            },
          }),
        );
        expect(prisma.tx.instructorCredentialEvent.create).toHaveBeenCalledWith(
          matching.objectContaining({
            data: matching.objectContaining({
              actorId: ADMIN,
              action: 'CREDENTIAL_REVIEWED',
            }),
          }),
        );
        expect(prisma.tx.$queryRaw).toHaveBeenCalled();
      },
    );

    it('requires the version the administrator actually reviewed', async () => {
      await expect(
        service.review(ADMIN, OWNER, {
          status: 'VERIFIED',
          expectedVersion: OWNER,
          note: 'Validado',
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect(prisma.tx.instructorCredential.update).not.toHaveBeenCalled();
    });

    it.each(['VERIFIED', 'DECLARED'] as const)(
      'does not review a credential in %s',
      async (status) => {
        prisma.tx.instructorCredential.findUnique.mockResolvedValue(
          credential({ status }),
        );
        await expect(
          service.review(ADMIN, OWNER, {
            status: 'VERIFIED',
            expectedVersion: VERSION,
            note: 'Validado',
          }),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(prisma.tx.instructorCredential.update).not.toHaveBeenCalled();
      },
    );

    it('requires evidence for review even if inconsistent data claims to be pending', async () => {
      prisma.tx.instructorCredential.findUnique.mockResolvedValue(
        credential({ ...noDocument(), status: 'PENDING' }),
      );
      await expect(
        service.review(ADMIN, OWNER, {
          status: 'VERIFIED',
          expectedVersion: VERSION,
          note: 'Validado',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('returns 404 when an administrator requests a missing user', async () => {
      prisma.tx.user.findUnique
        .mockResolvedValueOnce({
          id: ADMIN,
          name: 'Admin',
          email: 'admin@example.com',
          role: UserRole.ADMIN,
          dojoMemberships: [],
        })
        .mockResolvedValueOnce(null);
      await expect(service.getForAdmin(ADMIN, OWNER)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('authenticated controllers and DTO', () => {
    let own: InstructorCredentialsController;
    let admin: AdminInstructorCredentialsController;
    const ownerRequest = { user: { sub: OWNER } } as AuthenticatedRequest;
    const adminRequest = { user: { sub: ADMIN } } as AuthenticatedRequest;

    beforeEach(() => {
      own = new InstructorCredentialsController(service);
      admin = new AdminInstructorCredentialsController(service);
    });

    it('requires JWT on owner routes and JWT plus ADMIN role on administration', () => {
      const ownerGuards: unknown = Reflect.getMetadata(
        GUARDS_METADATA,
        InstructorCredentialsController,
      );
      const adminGuards: unknown = Reflect.getMetadata(
        GUARDS_METADATA,
        AdminInstructorCredentialsController,
      );
      const roles: unknown = Reflect.getMetadata(
        ROLES_KEY,
        AdminInstructorCredentialsController,
      );
      expect(ownerGuards).toEqual([JwtAuthGuard]);
      expect(adminGuards).toEqual([JwtAuthGuard, RolesGuard]);
      expect(roles).toEqual([UserRole.ADMIN]);
    });

    it('takes owner identity from the session for every owner mutation', async () => {
      const get = jest.spyOn(service, 'getOwn');
      const save = jest.spyOn(service, 'saveOwn');
      const put = jest.spyOn(service, 'uploadOwn');
      const remove = jest.spyOn(service, 'removeOwnDocument');
      await own.getOwn(ownerRequest);
      await own.saveOwn(ownerRequest, {
        grade: '4.º Dan',
        expectedVersion: VERSION,
      });
      await own.uploadOwn(ownerRequest, { expectedVersion: VERSION }, upload());
      await own.removeOwn(ownerRequest, { expectedVersion: VERSION });
      expect(get).toHaveBeenCalledWith(OWNER);
      expect(save).toHaveBeenCalledWith(OWNER, {
        grade: '4.º Dan',
        expectedVersion: VERSION,
      });
      expect(put).toHaveBeenCalledWith(OWNER, VERSION, upload());
      expect(remove).toHaveBeenCalledWith(OWNER, VERSION);
    });

    it('forwards the authenticated administrator and explicit target to each administrative route', async () => {
      const list = jest.spyOn(service, 'listForAdmin');
      const get = jest.spyOn(service, 'getForAdmin');
      const review = jest.spyOn(service, 'review');
      await admin.list(adminRequest, { page: 2 });
      await admin.get(adminRequest, OWNER);
      const dto = {
        expectedVersion: VERSION,
        status: 'VERIFIED' as const,
        note: 'Verificado',
      };
      await admin.review(adminRequest, OWNER, dto);
      expect(list).toHaveBeenCalledWith(ADMIN, { page: 2 });
      expect(get).toHaveBeenCalledWith(ADMIN, OWNER);
      expect(review).toHaveBeenCalledWith(ADMIN, OWNER, dto);
    });

    it.each(['owner', 'admin'] as const)(
      'serves %s download as a private attachment with no-store and sandbox',
      async (role) => {
        const response = { set: jest.fn(), send: jest.fn() };
        const target = response as unknown as Response;
        if (role === 'owner') {
          await own.downloadOwn(ownerRequest, target);
        } else {
          await admin.download(adminRequest, OWNER, target);
        }
        expect(response.set).toHaveBeenCalledWith({
          'Content-Type': 'application/pdf',
          'Content-Disposition':
            'attachment; filename="acreditacion"; filename*=UTF-8\'\'certificado.pdf',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "sandbox; default-src 'none'",
        });
        expect(response.send).toHaveBeenCalledWith(PDF);
      },
    );

    it.each(['VERIFIED', 'REUPLOAD'] as const)(
      'rejects too-short review DTO notes for %s',
      async (status) => {
        const dto = Object.assign(new ReviewInstructorCredentialDto(), {
          status,
          expectedVersion: VERSION,
          note: 'ab',
        });
        const errors = await validate(dto);
        expect(errors.map((error) => error.property)).toContain('note');
        dto.note = 'Validado';
        await expect(validate(dto)).resolves.toHaveLength(0);
      },
    );
  });
});
