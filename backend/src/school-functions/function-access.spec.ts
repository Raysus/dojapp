import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  activeFunctionWhere,
  assertFunctionAccess,
  assertReportAccess,
  assertTeachingAccess,
  FUNCTION_AGREEMENT_VERSION,
} from './function-access';
const db = {
  user: { findUnique: jest.fn() },
  dojoMembership: { findUnique: jest.fn() },
  schoolFunctionGrant: { findMany: jest.fn() },
};
const client = db as unknown as Prisma.TransactionClient;
const adult = {
  birthDate: new Date('1985-01-01'),
  accessMode: 'INDEPENDENT',
  emailVerifiedAt: new Date(),
  processorAgreementAcceptedAt: new Date(),
  processorAgreementVersion: FUNCTION_AGREEMENT_VERSION,
};
describe('supplemental school-function boundaries', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    db.user.findUnique.mockResolvedValue(adult);
    db.dojoMembership.findUnique.mockResolvedValue(null);
    db.schoolFunctionGrant.findMany.mockResolvedValue([]);
  });
  it('requires a current school-scoped grant even for a verified adult', async () => {
    await expect(
      assertFunctionAccess(client, 'school-a', 'adult', ['AUDITOR']),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.schoolFunctionGrant.findMany).toHaveBeenCalledWith({
      where: {
        ...activeFunctionWhere('adult', 'school-a', ['AUDITOR']),
        tournamentId: null,
      },
    });
  });
  it('limits active queries to school, function, date and revocation', () => {
    expect(
      activeFunctionWhere('adult', 'school-a', ['COORDINATOR'], '2026-10-27'),
    ).toEqual({
      userId: 'adult',
      dojoId: 'school-a',
      kind: { in: ['COORDINATOR'] },
      revokedAt: null,
      startDate: { lte: new Date('2026-10-27') },
      OR: [{ endDate: null }, { endDate: { gte: new Date('2026-10-27') } }],
    });
  });
  it.each([
    { birthDate: null },
    { birthDate: new Date('2020-01-01') },
    { emailVerifiedAt: null },
    { accessMode: 'MANAGED' },
    { accessMode: 'SHARED' },
    { processorAgreementVersion: 'old' },
    { processorAgreementAcceptedAt: null },
  ])(
    'rejects an ineligible account before examining grants: %j',
    async (patch) => {
      db.user.findUnique.mockResolvedValue({ ...adult, ...patch });
      await expect(
        assertFunctionAccess(client, 'school-a', 'adult', ['AUDITOR']),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(db.schoolFunctionGrant.findMany).not.toHaveBeenCalled();
    },
  );
  it('permits only the explicitly scoped judge tatami', async () => {
    db.schoolFunctionGrant.findMany.mockResolvedValue([
      { kind: 'TOURNAMENT_JUDGE', tatami: 'Tatami 1' },
    ]);
    await expect(
      assertFunctionAccess(
        client,
        'school-a',
        'adult',
        ['TOURNAMENT_JUDGE'],
        'tournament-a',
        'Tatami 2',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      assertFunctionAccess(
        client,
        'school-a',
        'adult',
        ['TOURNAMENT_JUDGE'],
        'tournament-a',
        'Tatami 1',
      ),
    ).resolves.toMatchObject({ tatami: 'Tatami 1' });
  });
  it('does not turn an auditor or coordinator into a teacher', async () => {
    db.schoolFunctionGrant.findMany.mockResolvedValue([{ kind: 'AUDITOR' }]);
    await expect(
      assertTeachingAccess(client, 'school-a', 'adult'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.schoolFunctionGrant.findMany).not.toHaveBeenCalled();
  });
  it('preserves existing teaching memberships without reading supplemental grants', async () => {
    db.dojoMembership.findUnique.mockResolvedValue({ role: 'INSTRUCTOR' });
    await expect(
      assertTeachingAccess(client, 'school-a', 'teacher'),
    ).resolves.toBeUndefined();
    expect(db.schoolFunctionGrant.findMany).not.toHaveBeenCalled();
  });
  it('does not authorize an ordinary student to read reports', async () => {
    db.dojoMembership.findUnique.mockResolvedValue({ role: 'STUDENT' });
    await expect(
      assertReportAccess(client, 'school-a', 'student'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('allows read-only reports only after the exact grant is checked', async () => {
    db.schoolFunctionGrant.findMany.mockResolvedValue([{ kind: 'AUDITOR' }]);
    await expect(
      assertReportAccess(client, 'school-a', 'adult'),
    ).resolves.toBeUndefined();
    expect(db.schoolFunctionGrant.findMany).toHaveBeenCalledWith({
      where: {
        ...activeFunctionWhere('adult', 'school-a', ['COORDINATOR', 'AUDITOR']),
        tournamentId: null,
      },
    });
  });
});
