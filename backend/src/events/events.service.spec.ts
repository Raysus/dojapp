import { matching } from '../../test/matchers';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DojoRole, UserRole } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { EventsService } from './events.service';

describe('EventsService', () => {
  let service: EventsService;
  const prisma = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    classResourcePlan: { count: jest.fn() },
    user: { findUnique: jest.fn() },
    dojo: { findUnique: jest.fn() },
    dojoEvent: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    dojoMembership: { findMany: jest.fn() },
  };
  const authz = { assertDojoRole: jest.fn(), assertUserInDojo: jest.fn() };

  const row = {
    id: 'evt-1',
    dojoId: 'dojo-1',
    title: 'Examen de kyu',
    body: 'Llevar gi limpio.',
    date: new Date('2099-12-01T12:00:00.000Z'),
    time: '10:00',
    place: 'Dojo Central',
    createdAt: new Date('2026-09-24T12:00:00.000Z'),
    updatedAt: new Date('2026-09-24T12:00:00.000Z'),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    );
    prisma.classResourcePlan.count.mockResolvedValue(0);
    prisma.user.findUnique.mockResolvedValue({ role: UserRole.PROFESSOR });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthorizationService, useValue: authz },
      ],
    }).compile();
    service = module.get(EventsService);
  });

  it('creates an event for professor or instructor', async () => {
    prisma.dojo.findUnique.mockResolvedValue({ id: 'dojo-1' });
    prisma.dojoEvent.create.mockResolvedValue(row);

    const created = await service.create('dojo-1', 'prof-1', {
      title: 'Examen de kyu',
      body: 'Llevar gi limpio.',
      date: '2099-12-01',
      time: '10:00',
      place: 'Dojo Central',
    });

    expect(authz.assertDojoRole).toHaveBeenCalledWith('prof-1', 'dojo-1', [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);
    expect(created.date).toBe('2099-12-01');
    expect(created.time).toBe('10:00');
    expect(created.place).toBe('Dojo Central');
  });

  it('rejects a blank title', async () => {
    await expect(
      service.create('dojo-1', 'prof-1', {
        title: '   ',
        date: '2026-10-04',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('lists upcoming events for a dojo member', async () => {
    prisma.dojoEvent.findMany.mockResolvedValue([
      row,
      {
        ...row,
        id: 'evt-old',
        date: new Date('2020-01-01T12:00:00.000Z'),
        title: 'Pasado',
      },
    ]);

    const listed = await service.listForDojo('dojo-1', 'prof-1', true);
    expect(authz.assertUserInDojo).toHaveBeenCalledWith('prof-1', 'dojo-1');
    expect(listed).toHaveLength(1);
    expect(listed[0].title).toBe('Examen de kyu');
  });

  it('groups a student upcoming events by dojo', async () => {
    prisma.dojoMembership.findMany.mockResolvedValue([
      { dojoId: 'dojo-1', dojo: { id: 'dojo-1', name: 'Dojo Central' } },
    ]);
    prisma.dojoEvent.findMany.mockResolvedValue([row]);

    const mine = await service.listMine('student-1');
    expect(mine).toEqual([
      {
        dojoId: 'dojo-1',
        dojoName: 'Dojo Central',
        events: [
          matching.objectContaining({ id: 'evt-1', title: 'Examen de kyu' }),
        ],
      },
    ]);
  });

  it('removes an event', async () => {
    prisma.dojoEvent.findFirst.mockResolvedValue({ id: 'evt-1' });
    prisma.dojoEvent.delete.mockResolvedValue(row);

    await expect(service.remove('dojo-1', 'evt-1', 'prof-1')).resolves.toEqual({
      ok: true,
    });
    expect(prisma.dojoEvent.delete).toHaveBeenCalledWith({
      where: { id: 'evt-1' },
    });
  });

  it('404s when updating a missing event', async () => {
    prisma.dojoEvent.findFirst.mockResolvedValue(null);
    await expect(
      service.update('dojo-1', 'missing', 'prof-1', { title: 'Otro' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
