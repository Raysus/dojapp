import { matching } from '../../test/matchers';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ScopedAccessService } from './scoped-access.service';

describe('Scoped academic access', () => {
  const db = {
    user: { findUnique: jest.fn() },
    dojo: { findUnique: jest.fn() },
    organization: { findUnique: jest.fn().mockResolvedValue({ id: 'o' }) },
    dojoMembership: { findUnique: jest.fn() },
    scopedAccessGrant: {
      findMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    accessPolicyEvent: { create: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  let service: ScopedAccessService;
  beforeEach(() => {
    jest.resetAllMocks();
    db.organization.findUnique.mockResolvedValue({ id: 'o' });
    db.user.findUnique.mockResolvedValue({
      id: 'person',
      role: 'PROFESSOR',
      accessMode: 'INDEPENDENT',
      birthDate: new Date('1990-01-01'),
      emailVerifiedAt: new Date(),
      processorAgreementAcceptedAt: new Date(),
      processorAgreementVersion: '2026-09-30',
    });
    db.dojo.findUnique.mockResolvedValue({ organizationId: 'org-a' });
    db.dojoMembership.findUnique.mockResolvedValue(null);
    db.$queryRaw.mockResolvedValue([]);
    db.$transaction.mockImplementation(
      (fn: (tx: typeof db) => Promise<unknown>) => fn(db),
    );
    service = new ScopedAccessService(db as unknown as PrismaService);
  });
  it('denies an unrelated school without granting management or membership', async () => {
    await expect(
      service.assertAcademic('person', 'dojo-b', 'exam.board.read'),
    ).rejects.toThrow(ForbiddenException);
    expect(db.dojoMembership.findUnique).toHaveBeenCalled();
    expect(db.scopedAccessGrant.create).not.toHaveBeenCalled();
  });
  it('resolves scope from the school and checks requested action, validity and revocation', async () => {
    db.$queryRaw.mockResolvedValue([{ id: 'grant' }]);
    await service.assertAcademic('person', 'dojo-a', 'exam.result.write');
    const [sql, ...values] = db.$queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    expect(sql.join('')).toContain('"revokedAt" IS NULL');
    expect(sql.join('')).toContain('CURRENT_TIMESTAMP');
    expect(values).toContain('org-a');
    expect(values).toContain('exam.result.write');
    expect(values).toContain('dojo-a');
  });
  it('never interprets the profile name as global admin', async () => {
    db.user.findUnique.mockResolvedValue({
      role: 'PROFESSOR',
      accessMode: 'INDEPENDENT',
    });
    await expect(
      service.assertAcademic('director', 'other', 'exam.result.write'),
    ).rejects.toThrow(ForbiddenException);
  });
  it('blocks managed accounts even if the grant lookup would match', async () => {
    db.user.findUnique.mockResolvedValue({
      role: 'STUDENT',
      accessMode: 'MANAGED',
    });
    db.$queryRaw.mockResolvedValue([{ id: 'grant' }]);
    await expect(
      service.assertAcademic('person', 'dojo-a', 'exam.board.read'),
    ).rejects.toThrow(ForbiddenException);
  });
  it('rejects scope ambiguity, unknown capabilities and incomplete dependencies', async () => {
    const draft: Parameters<ScopedAccessService['create']>[1] = {
      userId: 'p',
      profile: 'DIRECTOR',
      organizationId: 'o',
      dojoId: 'd',
      permissions: ['exam.result.write'],
      reason: 'Delegación académica',
    };
    await expect(service.create('admin', draft)).rejects.toThrow(
      BadRequestException,
    );
    delete draft.dojoId;
    await expect(service.create('admin', draft)).rejects.toThrow(/requiere/);
    draft.permissions = ['finance.write'];
    await expect(service.create('admin', draft)).rejects.toThrow(/inválidos/);
  });
  it('audits creation in the same transaction and does not promote the account', async () => {
    db.scopedAccessGrant.create.mockResolvedValue({ id: 'g' });
    await service.create('admin', {
      userId: 'p',
      profile: 'OBSERVER',
      organizationId: 'o',
      permissions: ['dojo.directory.read', 'exam.board.read'],
      reason: 'Observación autorizada',
    });
    expect(db.accessPolicyEvent.create).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({
          action: 'permission.granted',
          actorId: 'admin',
          subjectId: 'p',
        }),
      }),
    );
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });
  it('revokes with a row lock and records the original scope', async () => {
    db.scopedAccessGrant.findUnique.mockResolvedValue({
      id: 'g',
      userId: 'p',
      dojoId: 'd',
      organizationId: null,
      permissions: ['dojo.directory.read'],
      revokedAt: null,
    });
    await service.revoke('admin', 'g');
    expect(db.scopedAccessGrant.update).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({ revokedById: 'admin' }),
      }),
    );
    expect(db.accessPolicyEvent.create).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({
          action: 'permission.revoked',
          scope: 'DOJO:d',
        }),
      }),
    );
  });
});

describe('Sensitive access approval', () => {
  const grant = {
    id: 'g',
    userId: 'person',
    createdById: 'first',
    dojoId: 'dojo',
    organizationId: null,
    permissions: ['dojo.directory.read', 'finance.read'],
    approvalStatus: 'PENDING',
    revokedAt: null,
    expiresAt: null,
    examCallId: null,
  };
  const tx = {
    scopedAccessGrant: { findUnique: jest.fn(), update: jest.fn() },
    user: { findUnique: jest.fn() },
    accessPolicyEvent: { create: jest.fn() },
    $queryRaw: jest.fn(),
  };
  const db = {
    $transaction: (fn: (arg: typeof tx) => Promise<unknown>) => fn(tx),
  };
  beforeEach(() => {
    jest.resetAllMocks();
    tx.scopedAccessGrant.findUnique.mockResolvedValue(grant);
    tx.user.findUnique.mockResolvedValue({
      role: 'PROFESSOR',
      accessMode: 'INDEPENDENT',
      email: 'real@example.cl',
      birthDate: new Date('1990-01-01'),
      emailVerifiedAt: new Date(),
    });
  });
  it('does not permit the requester to approve their own sensitive grant', async () => {
    const service = new ScopedAccessService(db as unknown as PrismaService);
    await expect(
      service.decide('first', 'g', true, 'Solicitud verificada'),
    ).rejects.toThrow(/otro administrador/);
    expect(tx.scopedAccessGrant.update).not.toHaveBeenCalled();
  });
  it('keeps approval and its policy audit in one transaction', async () => {
    const service = new ScopedAccessService(db as unknown as PrismaService);
    await service.decide('second', 'g', true, 'Identidad y ámbito verificados');
    expect(tx.scopedAccessGrant.update).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({
          approvalStatus: 'APPROVED',
          approvedById: 'second',
        }),
      }),
    );
    expect(tx.accessPolicyEvent.create).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({
          action: 'permission.approved',
          actorId: 'second',
        }),
      }),
    );
  });
  it('does not activate expired requests', async () => {
    tx.scopedAccessGrant.findUnique.mockResolvedValue({
      ...grant,
      expiresAt: new Date(0),
    });
    const service = new ScopedAccessService(db as unknown as PrismaService);
    await expect(
      service.decide('second', 'g', true, 'Solicitud verificada'),
    ).rejects.toThrow(/venció/);
    expect(tx.scopedAccessGrant.update).not.toHaveBeenCalled();
  });
});
