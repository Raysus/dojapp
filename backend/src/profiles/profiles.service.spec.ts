import { resolveAction } from '../../test/resolve-action';
import { matching } from '../../test/matchers';
import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ProfilesService } from './profiles.service';

describe('ProfilesService', () => {
  let service: ProfilesService;
  const prisma = {
    user: { findUnique: jest.fn(), update: jest.fn() },
    studentProfile: { findUnique: jest.fn(), upsert: jest.fn() },
    dojoMembership: { count: jest.fn() },
    $transaction: jest.fn(),
  };
  const authz = {
    assertInstructorInDojo: jest.fn(),
    assertStudentInDojo: jest.fn(),
  };
  const audit = { record: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((ops: unknown[]) =>
      resolveAction(() => Promise.all(ops)),
    );
    prisma.dojoMembership.count.mockResolvedValue(0);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProfilesService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthorizationService, useValue: authz },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = module.get(ProfilesService);
  });

  it('saves contact on the user and health notes per school', async () => {
    prisma.user.update.mockResolvedValue({});
    prisma.studentProfile.upsert.mockResolvedValue({});
    prisma.user.findUnique.mockResolvedValue({
      phone: '+56 9 1111 2222',
      birthDate: new Date('2015-03-04T00:00:00.000Z'),
    });
    prisma.studentProfile.findUnique.mockResolvedValue({
      emergencyName: 'Mamá',
      emergencyPhone: '+56 9 3333 4444',
      medicalNotes: 'Asma: inhalador en la mochila',
      privateNotes: null,
      updatedAt: new Date('2026-09-29T12:00:00.000Z'),
    });

    const view = await service.update('dojo-1', 'student-1', 'prof-1', {
      phone: ' +56 9 1111 2222 ',
      birthDate: '2015-03-04',
      medicalNotes: 'Asma: inhalador en la mochila',
      privateNotes: '   ',
    });

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'student-1' },
      data: { phone: '+56 9 1111 2222', birthDate: matching.any(Date) },
    });
    expect(prisma.studentProfile.upsert).toHaveBeenCalledWith({
      where: { userId_dojoId: { userId: 'student-1', dojoId: 'dojo-1' } },
      update: {
        medicalNotes: 'Asma: inhalador en la mochila',
        privateNotes: null,
      },
      create: {
        userId: 'student-1',
        dojoId: 'dojo-1',
        medicalNotes: 'Asma: inhalador en la mochila',
        privateNotes: null,
      },
    });
    expect(view).toMatchObject({
      birthDate: '2015-03-04',
      emergencyName: 'Mamá',
      sharedLocked: false,
    });
  });

  describe('a student who also trains in another school', () => {
    beforeEach(() => {
      prisma.dojoMembership.count.mockResolvedValue(1);
      prisma.studentProfile.upsert.mockResolvedValue({});
      prisma.user.findUnique.mockResolvedValue({
        phone: '+56 9 1111 2222',
        birthDate: new Date('2015-03-04T00:00:00.000Z'),
      });
    });

    it('cannot get their phone or birth date changed by this school', async () => {
      await expect(
        service.update('dojo-1', 'student-1', 'prof-1', {
          phone: '+56 9 9999 0000',
          birthDate: '2015-03-04',
        }),
      ).rejects.toThrow('también está en otra escuela');
      await expect(
        service.update('dojo-1', 'student-1', 'prof-1', {
          phone: '+56 9 1111 2222',
          birthDate: '2010-01-01',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('still lets the school save its own notes when the shared fields are unchanged', async () => {
      const view = await service.update('dojo-1', 'student-1', 'prof-1', {
        phone: '+56 9 1111 2222',
        birthDate: '2015-03-04',
        medicalNotes: 'Rodilla',
      });
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.studentProfile.upsert).toHaveBeenCalled();
      expect(view.sharedLocked).toBe(true);
    });
  });

  it('is only for staff of the school', async () => {
    authz.assertInstructorInDojo.mockRejectedValue(new ForbiddenException());
    await expect(
      service.get('dojo-1', 'student-1', 'student-2'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.studentProfile.findUnique).not.toHaveBeenCalled();
  });
});
