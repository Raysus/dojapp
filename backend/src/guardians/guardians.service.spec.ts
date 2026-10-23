import { matching } from '../../test/matchers';
import { FamilyAccessService } from '../authorization/family-access.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { GuardiansService } from './guardians.service';

describe('GuardiansService', () => {
  const prisma = {
    user: { findUnique: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    consentRecord: { findMany: jest.fn() },
    dojo: { findUniqueOrThrow: jest.fn() },
    guardianLink: {
      count: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    dojoMembership: { findMany: jest.fn() },
    refreshToken: { findMany: jest.fn(), count: jest.fn() },
  };
  const authz = {
    assertInstructorInDojo: jest.fn(),
    assertStudentInDojo: jest.fn(),
  };
  const passwordTokens = {
    mailEnabled: true,
    sendInvite: jest.fn(),
    sendReset: jest.fn(),
    assertSchoolCanInvite: jest.fn(),
  };
  const students = { getMyStats: jest.fn(), getAvailableContents: jest.fn() };
  const schedule = { listMine: jest.fn() };
  const events = { listMine: jest.fn() };
  const consents = { listMine: jest.fn(), saveAsGuardian: jest.fn() };
  const tournaments = { myResults: jest.fn() };
  const fees = { listMine: jest.fn() };
  let service: GuardiansService;

  beforeEach(() => {
    jest.clearAllMocks();
    passwordTokens.mailEnabled = true;
    authz.assertStudentInDojo.mockResolvedValue({
      dojo: { name: 'Dojo Centro' },
      user: { id: 'ana', name: 'Ana Pérez' },
    });
    prisma.$transaction.mockImplementation(
      (fn: (client: typeof prisma) => Promise<unknown>) => fn(prisma),
    );
    prisma.guardianLink.count.mockResolvedValue(0);
    prisma.consentRecord.findMany.mockResolvedValue([]);
    prisma.dojo.findUniqueOrThrow.mockResolvedValue({
      name: 'Norte',
      slug: null,
      enrollmentOpen: false,
    });
    students.getAvailableContents.mockResolvedValue([]);
    prisma.guardianLink.findUnique.mockResolvedValue({
      guardian: { id: 'mom', name: 'Carla' },
    });
    prisma.guardianLink.findMany.mockResolvedValue([]);
    prisma.refreshToken.findMany.mockResolvedValue([]);
    service = new GuardiansService(
      prisma as never,
      authz as never,
      passwordTokens as never,
      students as never,
      schedule as never,
      events as never,
      consents as never,
      tournaments as never,
      fees as never,
      new FamilyAccessService(prisma as never, authz as never),
      {
        myBook: jest.fn().mockResolvedValue({ records: [], transfers: [] }),
      } as never,
      {} as never,
    );
  });

  describe('add', () => {
    it('creates a guardian account and invites them naming the child', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'mom',
        email: 'mama@demo.cl',
        name: 'Carla',
        role: UserRole.GUARDIAN,
      });
      prisma.guardianLink.findUnique.mockResolvedValue(null);
      passwordTokens.sendInvite.mockResolvedValue(true);

      const res = await service.add('d1', 'ana', 'sensei', {
        name: ' Carla ',
        email: ' Mama@Demo.cl ',
        relation: 'Madre',
      });

      expect(
        (
          (prisma.user.create.mock.calls as unknown[][])[0][0] as {
            data: unknown;
          }
        ).data,
      ).toMatchObject({
        email: 'mama@demo.cl',
        name: 'Carla',
        role: UserRole.GUARDIAN,
        mustChangePassword: false,
      });
      expect(passwordTokens.sendInvite).toHaveBeenCalledWith(
        matching.objectContaining({ id: 'mom' }),
        'Dojo Centro',
        'Ana Pérez',
      );
      expect(prisma.guardianLink.create).toHaveBeenCalledWith({
        data: {
          guardianId: 'mom',
          studentId: 'ana',
          dojoId: 'd1',
          relation: 'Madre',
          paymentResponsible: true,
          createdById: 'sensei',
        },
      });
      expect(res.invitation).toBe('sent');
    });

    it('asks for a temporary password when mail is off', async () => {
      passwordTokens.mailEnabled = false;
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(
        service.add('d1', 'ana', 'sensei', {
          name: 'Carla',
          email: 'mama@demo.cl',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('links a parent who already trains as a student', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'papa',
        email: 'papa@demo.cl',
        name: 'Pedro',
        role: UserRole.STUDENT,
      });
      prisma.guardianLink.findUnique.mockResolvedValue(null);
      await service.add('d1', 'ana', 'sensei', {
        name: 'Pedro',
        email: 'papa@demo.cl',
      });
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(passwordTokens.sendInvite).not.toHaveBeenCalled();
      expect(prisma.guardianLink.create).toHaveBeenCalled();
    });

    it('links a parent who teaches with their own account', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'p',
        email: 's@d.cl',
        name: 'S',
        role: UserRole.PROFESSOR,
      });
      prisma.guardianLink.findUnique.mockResolvedValue(null);
      await service.add('d1', 'ana', 'sensei', {
        name: 'S',
        email: 's@d.cl',
        relation: 'Padre',
      });
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(passwordTokens.sendInvite).not.toHaveBeenCalled();
      expect(prisma.guardianLink.create).toHaveBeenCalledWith({
        data: {
          guardianId: 'p',
          studentId: 'ana',
          dojoId: 'd1',
          relation: 'Padre',
          paymentResponsible: true,
          createdById: 'sensei',
        },
      });
    });

    it('refuses admin accounts, the student themself and duplicates', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'a',
        email: 'a@d.cl',
        name: 'A',
        role: UserRole.ADMIN,
      });
      await expect(
        service.add('d1', 'ana', 'sensei', { name: 'A', email: 'a@d.cl' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'ana',
        email: 'ana@d.cl',
        name: 'Ana',
        role: UserRole.STUDENT,
      });
      await expect(
        service.add('d1', 'ana', 'sensei', { name: 'Ana', email: 'ana@d.cl' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'mom',
        email: 'm@d.cl',
        name: 'M',
        role: UserRole.GUARDIAN,
      });
      prisma.guardianLink.findUnique.mockResolvedValueOnce({ id: 'l1' });
      await expect(
        service.add('d1', 'ana', 'sensei', { name: 'M', email: 'm@d.cl' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.guardianLink.create).not.toHaveBeenCalled();
    });
  });

  describe('children', () => {
    it('only shows dojos where the child is still a student', async () => {
      prisma.guardianLink.findMany.mockResolvedValue([
        {
          studentId: 'ana',
          dojoId: 'd1',
          relation: 'Madre',
          student: { name: 'Ana' },
          dojo: { name: 'Centro' },
        },
        {
          studentId: 'ana',
          dojoId: 'd2',
          relation: 'Madre',
          student: { name: 'Ana' },
          dojo: { name: 'Norte' },
        },
      ]);
      prisma.dojoMembership.findMany.mockResolvedValue([
        { userId: 'ana', dojoId: 'd2' },
      ]);
      students.getMyStats.mockResolvedValue([
        { dojoId: 'd2', grade: '9° kyu' },
      ]);
      schedule.listMine.mockResolvedValue([]);
      events.listMine.mockResolvedValue([
        { dojoId: 'd2', events: [{ id: 'e1' }] },
      ]);
      consents.listMine.mockResolvedValue([{ dojoId: 'd2', pendingCount: 2 }]);
      tournaments.myResults.mockResolvedValue({
        medals: { gold: 1, silver: 0, bronze: 0 },
        results: [],
      });
      fees.listMine.mockResolvedValue([]);

      const [child] = await service.children('mom');

      expect(child.dojos).toHaveLength(1);
      expect(child.dojos[0]).toMatchObject({
        dojoId: 'd2',
        dojoName: 'Norte',
        stats: { grade: '9° kyu' },
        events: [{ id: 'e1' }],
        consents: { pendingCount: 2 },
      });
      expect(child.medals.gold).toBe(1);
    });

    it('returns nothing without links', async () => {
      await expect(service.children('nobody')).resolves.toEqual([]);
      expect(prisma.dojoMembership.findMany).not.toHaveBeenCalled();
    });
  });

  describe('signConsents', () => {
    it('signs in the guardian name only with a link for that dojo', async () => {
      prisma.guardianLink.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.signConsents('mom', 'ana', {
          dojoId: 'd9',
          decisions: [{ kind: 'IMAGE_USE', granted: true }],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      prisma.guardianLink.findUnique.mockResolvedValueOnce({
        guardian: { id: 'mom', name: 'Carla' },
      });
      await service.signConsents('mom', 'ana', {
        dojoId: 'd1',
        decisions: [{ kind: 'IMAGE_USE', granted: true }],
      });
      expect(consents.saveAsGuardian).toHaveBeenCalledWith(
        'ana',
        { id: 'mom', name: 'Carla' },
        'd1',
        [{ kind: 'IMAGE_USE', granted: true }],
      );
    });
  });
});
