import { matching } from '../../test/matchers';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DojoRole, UserRole } from '@prisma/client';
import { PasswordTokensService } from '../auth/password-tokens.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TeamService } from './team.service';

describe('TeamService', () => {
  let service: TeamService;
  const tx = {
    $queryRaw: jest.fn(),
    classResourcePlan: { count: jest.fn() },
    user: { create: jest.fn() },
    dojoMembership: {
      create: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
    },
  };
  const prisma = {
    dojo: { findUnique: jest.fn() },
    user: { findUnique: jest.fn() },
    dojoMembership: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
    refreshToken: { groupBy: jest.fn(), count: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  const passwordTokens = {
    mailEnabled: true,
    sendInstructorInvite: jest.fn(),
    assertSchoolCanInvite: jest.fn(),
  };
  const mail = { send: jest.fn() };
  const audit = { record: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    tx.classResourcePlan.count.mockResolvedValue(0);
    tx.dojoMembership.findUnique.mockResolvedValue({ role: 'INSTRUCTOR' });
    tx.dojoMembership.delete.mockImplementation((args: unknown) => {
      prisma.dojoMembership.delete(args);
      return Promise.resolve({});
    });
    prisma.dojo.findUnique.mockResolvedValue({ name: 'Kaizen' });
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.dojoMembership.findUnique.mockResolvedValue(null);
    tx.user.create.mockResolvedValue({
      id: 'u-new',
      email: 'ana@correo.cl',
      name: 'Ana',
    });
    passwordTokens.sendInstructorInvite.mockResolvedValue(true);
    mail.send.mockResolvedValue(true);
    const module = await Test.createTestingModule({
      providers: [
        TeamService,
        { provide: PrismaService, useValue: prisma },
        { provide: PasswordTokensService, useValue: passwordTokens },
        { provide: MailService, useValue: mail },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = module.get(TeamService);
  });

  it('creates a professor account for a new instructor and invites them', async () => {
    const result = await service.addInstructor(
      'd1',
      { name: ' Ana ', email: ' Ana@Correo.CL ' },
      'sensei',
    );

    expect(tx.user.create).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({
          email: 'ana@correo.cl',
          name: 'Ana',
          role: UserRole.PROFESSOR,
        }),
      }),
    );
    expect(tx.dojoMembership.create).toHaveBeenCalledWith({
      data: { userId: 'u-new', dojoId: 'd1', role: DojoRole.INSTRUCTOR },
    });
    expect(passwordTokens.sendInstructorInvite).toHaveBeenCalledWith(
      { id: 'u-new', email: 'ana@correo.cl', name: 'Ana' },
      'Kaizen',
    );
    expect(result).toEqual({ id: 'u-new', invitation: 'sent' });
  });

  it('does not invite anyone until the school has a confirmed email', async () => {
    passwordTokens.assertSchoolCanInvite.mockRejectedValueOnce(
      new ForbiddenException('Confirma tu correo'),
    );
    await expect(
      service.addInstructor(
        'd1',
        { name: 'Ana', email: 'ana@correo.cl' },
        'sensei',
      ),
    ).rejects.toThrow('Confirma tu correo');
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
    expect(passwordTokens.sendInstructorInvite).not.toHaveBeenCalled();
  });

  it('adds an existing professor account without touching its password', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u-2',
      email: 'sensei@correo.cl',
      name: 'Sensei',
      role: UserRole.PROFESSOR,
    });

    const result = await service.addInstructor(
      'd1',
      { name: 'Sensei', email: 'sensei@correo.cl' },
      'sensei',
    );

    expect(prisma.dojoMembership.create).toHaveBeenCalledWith({
      data: { userId: 'u-2', dojoId: 'd1', role: DojoRole.INSTRUCTOR },
    });
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(passwordTokens.sendInstructorInvite).not.toHaveBeenCalled();
    expect(mail.send).toHaveBeenCalledWith(
      matching.objectContaining({ to: 'sensei@correo.cl' }),
    );
    expect(result).toEqual({ id: 'u-2', invitation: 'existing' });
  });

  it('does not turn a student or guardian account into staff', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u-3',
      email: 'a@b.cl',
      name: 'A',
      role: UserRole.STUDENT,
    });

    await expect(
      service.addInstructor('d1', { name: 'A', email: 'a@b.cl' }, 'sensei'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
  });

  it('does not add someone who already belongs to the school', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u-2',
      email: 's@b.cl',
      name: 'S',
      role: UserRole.PROFESSOR,
    });
    prisma.dojoMembership.findUnique.mockResolvedValue({
      role: DojoRole.PROFESSOR,
    });

    await expect(
      service.addInstructor('d1', { name: 'S', email: 's@b.cl' }, 'sensei'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('only removes instructors, never the sensei', async () => {
    prisma.dojoMembership.findUnique.mockResolvedValue({
      role: DojoRole.PROFESSOR,
      user: { id: 'u-1', email: 'x', name: 'x' },
      dojo: { name: 'Kaizen' },
    });

    await expect(service.remove('d1', 'u-1', 'sensei')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.dojoMembership.delete).not.toHaveBeenCalled();

    prisma.dojoMembership.findUnique.mockResolvedValue({
      role: DojoRole.INSTRUCTOR,
      user: { id: 'u-4', email: 'x', name: 'x' },
      dojo: { name: 'Kaizen' },
    });
    await service.remove('d1', 'u-4', 'sensei');
    expect(prisma.dojoMembership.delete).toHaveBeenCalledWith({
      where: { userId_dojoId: { userId: 'u-4', dojoId: 'd1' } },
    });
  });

  it('lists the team with who already signed in', async () => {
    prisma.dojoMembership.findMany.mockResolvedValue([
      {
        role: DojoRole.PROFESSOR,
        user: { id: 'u-1', name: 'Sensei', email: 's@b.cl' },
      },
      {
        role: DojoRole.INSTRUCTOR,
        user: { id: 'u-4', name: 'Ana', email: 'a@b.cl' },
      },
    ]);
    prisma.refreshToken.groupBy.mockResolvedValue([{ userId: 'u-1' }]);

    expect(await service.list('d1')).toEqual([
      {
        id: 'u-1',
        name: 'Sensei',
        email: 's@b.cl',
        role: DojoRole.PROFESSOR,
        signedIn: true,
      },
      {
        id: 'u-4',
        name: 'Ana',
        email: 'a@b.cl',
        role: DojoRole.INSTRUCTOR,
        signedIn: false,
      },
    ]);
  });
});
