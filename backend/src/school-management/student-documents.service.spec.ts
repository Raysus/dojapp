import { resolveAction } from '../../test/resolve-action';
import { matching } from '../../test/matchers';
import { ForbiddenException } from '@nestjs/common';
import { StudentDocumentsService } from './student-documents.service';

describe('StudentDocumentsService', () => {
  const requirement = {
    id: 'requirement',
    title: 'Certificado',
    required: true,
    expiryRequired: true,
  };
  const file = (
    status: string,
    createdAt: string,
    validUntil = '2027-12-31',
  ) => ({
    requirementId: requirement.id,
    status,
    withdrawnAt: null,
    createdAt: new Date(createdAt),
    validUntil: new Date(validUntil),
  });
  const prisma = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    documentNoticePreference: { findMany: jest.fn() },
    enrollmentRequirement: { findMany: jest.fn() },
    studentDocument: { findMany: jest.fn(), findFirst: jest.fn() },
    user: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
    dojoMembership: { findUnique: jest.fn() },
    guardianLink: { findMany: jest.fn(), findUnique: jest.fn() },
  };
  const push = { notifyDocumentRenewals: jest.fn() };
  let service: StudentDocumentsService;
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-10-22T12:15:00Z'));
    service = new StudentDocumentsService(prisma as never, push as never);
    prisma.$transaction.mockImplementation(
      (run: (client: typeof prisma) => Promise<unknown>) => run(prisma),
    );
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.enrollmentRequirement.findMany.mockResolvedValue([]);
    prisma.studentDocument.findMany.mockResolvedValue([]);
    prisma.user.findUnique.mockResolvedValue({
      birthDate: new Date('1980-01-01'),
      accessMode: 'INDEPENDENT',
    });
    prisma.user.findUniqueOrThrow.mockResolvedValue({
      birthDate: new Date('1980-01-01'),
      accessMode: 'INDEPENDENT',
    });
    prisma.dojoMembership.findUnique.mockResolvedValue({ role: 'STUDENT' });
  });
  afterEach(() => jest.useRealTimers());
  it('clears obsolete correction alerts after accepting a replacement, regardless of input order', () => {
    const files = [
      file('REUPLOAD', '2026-09-01'),
      file('ACCEPTED', '2026-10-01'),
    ];
    const result = service['states']([requirement], files);
    expect(result.requirements[0]).toMatchObject({
      state: 'CURRENT',
      correction: false,
    });
  });
  it('does not ask the family to correct a rejected old version while its replacement is pending', () => {
    const result = service['states'](
      [requirement],
      [file('REUPLOAD', '2026-09-01'), file('PENDING', '2026-10-01')],
    );
    expect(result.requirements[0]).toMatchObject({
      state: 'PENDING',
      pending: true,
      correction: false,
    });
  });
  it('continues to surface a new correction request while the previous accepted file remains valid', () => {
    const result = service['states'](
      [requirement],
      [file('ACCEPTED', '2026-09-01'), file('REUPLOAD', '2026-10-01')],
    );
    expect(result.requirements[0]).toMatchObject({
      state: 'CURRENT',
      correction: true,
    });
  });
  it('does not invalidate a valid document merely because a replacement awaits review', () => {
    const result = service['states'](
      [requirement],
      [file('PENDING', '2026-10-01'), file('ACCEPTED', '2026-09-01')],
    );
    expect(result.requirements[0]).toMatchObject({
      state: 'CURRENT',
      pending: true,
    });
  });
  it('notifies for a current child if another child was unlinked during the reminder sweep', async () => {
    prisma.documentNoticePreference.findMany.mockResolvedValue([
      { dojoId: 'dojo', userId: 'adult', enabled: true },
    ]);
    prisma.user.findUnique.mockResolvedValue({
      email: 'adult@example.invalid',
      birthDate: new Date('1980-01-01'),
      accessMode: 'INDEPENDENT',
    });
    prisma.dojoMembership.findUnique.mockResolvedValue(null);
    prisma.guardianLink.findMany.mockResolvedValue([
      { studentId: 'old-child' },
      { studentId: 'current-child' },
    ]);
    jest.spyOn(service, 'list').mockImplementation((_dojo, child) =>
      resolveAction(() => {
        if (child === 'old-child') throw new ForbiddenException();
        return {
          requirements: [{ state: 'MISSING', correction: false }],
        } as never;
      }),
    );
    jest.spyOn(service, 'preference').mockResolvedValue({ enabled: true });
    await service['work']();
    expect(prisma.guardianLink.findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({
          student: {
            dojoMemberships: { some: { dojoId: 'dojo', role: 'STUDENT' } },
          },
        }),
      }),
    );
    expect(push.notifyDocumentRenewals).toHaveBeenCalledWith(
      'adult',
      'documents:dojo:adult:2026-10-22',
      '/familia?hijo=current-child&dojo=dojo&ver=documentos',
    );
  });
  it('allows a minor to read their documents but reserves uploads for their adult guardian', async () => {
    prisma.user.findUnique.mockResolvedValue({
      birthDate: new Date('2016-01-01'),
      accessMode: 'SHARED',
    });
    prisma.user.findUniqueOrThrow.mockResolvedValue({
      birthDate: new Date('2016-01-01'),
      accessMode: 'SHARED',
    });
    expect(await service.list('dojo', 'kid', 'kid')).toMatchObject({
      canUpload: false,
    });
    await expect(
      service.upload(
        'dojo',
        'kid',
        'kid',
        { requirementId: 'requirement' },
        {
          buffer: Buffer.from('%PDF-1.7'),
          size: 8,
          originalname: 'certificado.pdf',
        },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('blocks a different family before retrieving any private files', async () => {
    prisma.guardianLink.findUnique.mockResolvedValue(null);
    await expect(
      service.download('dojo', 'kid', 'stranger', 'file'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.studentDocument.findFirst).not.toHaveBeenCalled();
  });
  it('keeps clinical document review restricted to the responsible professor', async () => {
    prisma.dojoMembership.findUnique.mockResolvedValue({ role: 'INSTRUCTOR' });
    await expect(
      service.list('dojo', 'kid', 'instructor', true),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.studentDocument.findMany).not.toHaveBeenCalled();
  });
  it('keeps notifications disabled unless the user opted in', async () => {
    prisma.documentNoticePreference.findMany.mockResolvedValue([]);
    await service['work']();
    expect(push.notifyDocumentRenewals).not.toHaveBeenCalled();
  });
});
