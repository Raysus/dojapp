import { matching } from '../../test/matchers';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { CareService } from './care.service';

describe('CareService', () => {
  const tx = {
    $queryRaw: jest.fn(),
    dojoMembership: { findUnique: jest.fn(), findFirst: jest.fn() },
    careCase: { findUnique: jest.fn(), upsert: jest.fn() },
    studentFollowUp: { create: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const prisma = { $transaction: jest.fn() };
  const open = {
    status: 'OPEN',
    ownerId: 'teacher',
    nextContactDate: '2026-10-23',
    actionNote: 'Consultar el regreso a clases',
  };
  let service: CareService;
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-10-22T15:00:00Z'));
    prisma.$transaction.mockImplementation(
      (run: (client: typeof tx) => Promise<unknown>) => run(tx),
    );
    tx.$queryRaw.mockResolvedValue([]);
    tx.dojoMembership.findUnique.mockResolvedValue({ role: 'PROFESSOR' });
    tx.dojoMembership.findFirst.mockResolvedValue({ id: 'membership' });
    tx.careCase.findUnique.mockResolvedValue(null);
    tx.careCase.upsert.mockResolvedValue({ id: 'case' });
    service = new CareService(prisma as never, {} as never, {} as never);
  });
  afterEach(() => jest.useRealTimers());
  it('does not record an actual contact merely because a follow-up is scheduled', async () => {
    await service.save('dojo', 'teacher', 'kid', open);
    expect(tx.careCase.upsert).toHaveBeenCalled();
    expect(tx.studentFollowUp.create).not.toHaveBeenCalled();
  });
  it('records an explicitly confirmed contact and its author', async () => {
    await service.save('dojo', 'teacher', 'kid', {
      ...open,
      contactNote: '  Hablamos con su apoderada  ',
    });
    expect(tx.studentFollowUp.create).toHaveBeenCalledWith({
      data: {
        dojoId: 'dojo',
        userId: 'kid',
        contactedById: 'teacher',
        note: 'Hablamos con su apoderada',
      },
    });
  });
  it('prevents a stale edit from overwriting another teacher’s work', async () => {
    tx.careCase.findUnique.mockResolvedValue({
      updatedAt: new Date('2026-10-22T10:00:00Z'),
    });
    await expect(
      service.save('dojo', 'teacher', 'kid', {
        ...open,
        expectedUpdatedAt: '2026-10-21T10:00:00Z',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.careCase.upsert).not.toHaveBeenCalled();
  });
  it('rejects an impossible calendar date instead of silently changing the contact day', async () => {
    await expect(
      service.save('dojo', 'teacher', 'kid', {
        ...open,
        nextContactDate: '2027-02-31',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.careCase.upsert).not.toHaveBeenCalled();
  });
  it('closes the case with an explicit outcome and clears its next contact', async () => {
    await service.save('dojo', 'teacher', 'kid', {
      ...open,
      status: 'RESOLVED',
      outcome: 'RETURNED',
    });
    expect(tx.careCase.upsert).toHaveBeenCalledWith(
      matching.objectContaining({
        update: matching.objectContaining({
          status: 'RESOLVED',
          outcome: 'RETURNED',
          nextContactDate: null,
        }),
      }),
    );
  });
  it('requires a closing outcome and keeps the case unchanged when omitted', async () => {
    await expect(
      service.save('dojo', 'teacher', 'kid', { ...open, status: 'RESOLVED' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.careCase.upsert).not.toHaveBeenCalled();
  });
});
