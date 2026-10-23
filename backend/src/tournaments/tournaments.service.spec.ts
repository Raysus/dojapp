import { resolveAction } from '../../test/resolve-action';
import { matching } from '../../test/matchers';
import { CONSENT_KINDS, CONSENT_VERSIONS } from '../consents/consents.catalog';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { TournamentsService } from './tournaments.service';

describe('TournamentsService', () => {
  const tournament = {
    id: 't1',
    dojoId: 'd1',
    title: 'Copa Primavera',
    date: new Date('2026-10-18T00:00:00.000Z'),
    place: 'Gimnasio municipal',
    hosted: true,
    notes: '',
  };
  const prisma = {
    consentRecord: { findMany: jest.fn() },
    tournament: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    tournamentCategory: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
    },
    tournamentEntry: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
    },
    tournamentDeskEvent: { count: jest.fn() },
    tournamentMatch: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    dojoMembership: { findMany: jest.fn() },
    studentGrade: { findMany: jest.fn() },
    user: { findMany: jest.fn() },
    $queryRaw: jest.fn(),
    auditEvent: { create: jest.fn() },
    $transaction: jest.fn(),
  };
  const authz = {
    assertInstructorInDojo: jest.fn(),
    assertProfessorInDojo: jest.fn(),
    assertStudentInDojo: jest.fn(),
  };
  let service: TournamentsService;

  const cat = (id: string, extra = {}) => ({
    id,
    tournamentId: 't1',
    name: id,
    discipline: 'KUMITE',
    gender: 'MIXED',
    minAge: null,
    maxAge: null,
    minWeight: null,
    maxWeight: null,
    minGradeOrder: null,
    maxGradeOrder: null,
    sortOrder: 0,
    matches: [],
    ...extra,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.tournamentDeskEvent.count.mockResolvedValue(0);
    prisma.$queryRaw.mockResolvedValue([{ id: 'membership' }]);
    prisma.consentRecord.findMany.mockImplementation(
      ({ where }: { where: { userId: string } }) =>
        Promise.resolve(
          CONSENT_KINDS.map((kind) => ({
            userId: where.userId,
            kind,
            granted: true,
            version: CONSENT_VERSIONS[kind],
            source: 'SELF',
            signerName: null,
            signerIsGuardian: false,
            createdAt: new Date(),
          })),
        ),
    );
    prisma.$transaction.mockImplementation(
      (ops: Promise<unknown>[] | ((tx: typeof prisma) => Promise<unknown>)) =>
        resolveAction(() =>
          typeof ops === 'function' ? ops(prisma) : Promise.all(ops),
        ),
    );
    prisma.tournament.findFirst.mockResolvedValue(tournament);
    prisma.tournamentCategory.findMany.mockResolvedValue([]);
    prisma.tournamentEntry.findMany.mockResolvedValue([]);
    service = new TournamentsService(
      prisma as unknown as PrismaService,
      authz as unknown as AuthorizationService,
    );
  });

  it('registers students in the category that fits their age and grade', async () => {
    prisma.tournamentCategory.findMany.mockResolvedValueOnce([
      cat('infantil', { minAge: 8, maxAge: 11 }),
      cat('juvenil', { minAge: 12, maxAge: 15 }),
    ]);
    prisma.dojoMembership.findMany.mockResolvedValue([
      { user: { id: 'ana', name: 'Ana', birthDate: new Date('2016-03-01') } },
      { user: { id: 'beto', name: 'Beto', birthDate: new Date('2012-01-10') } },
      { user: { id: 'cami', name: 'Cami', birthDate: null } },
    ]);
    prisma.studentGrade.findMany.mockResolvedValue([]);
    prisma.tournamentEntry.findMany.mockResolvedValueOnce([]);

    await service.addEntries('d1', 't1', 'prof', {
      userIds: ['ana', 'beto', 'cami'],
    });

    expect(prisma.tournamentEntry.createMany).toHaveBeenCalledWith({
      data: [
        matching.objectContaining({ userId: 'ana', categoryId: 'infantil' }),
        matching.objectContaining({ userId: 'beto', categoryId: 'juvenil' }),
        matching.objectContaining({ userId: 'cami', categoryId: null }),
      ],
    });
  });

  it('only takes guests from other clubs when the school hosts', async () => {
    prisma.tournament.findFirst.mockResolvedValue({
      ...tournament,
      hosted: false,
    });
    await expect(
      service.addEntries('d1', 't1', 'prof', {
        guest: { name: 'Pedro', clubName: 'Club Norte' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects students from another school', async () => {
    prisma.dojoMembership.findMany.mockResolvedValue([]);
    prisma.studentGrade.findMany.mockResolvedValue([]);
    await expect(
      service.addEntries('d1', 't1', 'prof', { userIds: ['intruso'] }),
    ).rejects.toThrow('Hay alumnos que no pertenecen a esta escuela');
  });

  it('does not redraw a bracket with results unless confirmed', async () => {
    prisma.tournamentCategory.findFirst.mockResolvedValue(cat('k'));
    prisma.tournamentMatch.findMany.mockResolvedValue([
      {
        round: 1,
        slot: 0,
        akaEntryId: 'a',
        aoEntryId: 'b',
        winnerEntryId: 'a',
      },
    ]);
    prisma.tournamentEntry.findMany.mockResolvedValueOnce([
      { id: 'a' },
      { id: 'b' },
    ]);
    await expect(
      service.generateBracket('d1', 't1', 'k', 'prof'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('draws a bracket and clears previous medals', async () => {
    service.random = () => 0;
    prisma.tournamentCategory.findFirst.mockResolvedValue(cat('k'));
    prisma.tournamentMatch.findMany.mockResolvedValue([]);
    prisma.tournamentEntry.findMany.mockResolvedValueOnce([
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
    ]);

    await service.generateBracket('d1', 't1', 'k', 'prof');

    const rows = (
      (prisma.tournamentMatch.createMany.mock.calls as unknown[][])[0][0] as {
        data: Array<{
          round: number;
          position: number;
          winnerEntryId: string | null;
        }>;
      }
    ).data;
    expect(rows).toHaveLength(3);
    expect(rows.filter((m: { round: number }) => m.round === 1)).toHaveLength(
      2,
    );
    expect(prisma.tournamentEntry.updateMany).toHaveBeenCalledWith({
      where: { categoryId: 'k' },
      data: { place: null },
    });
  });

  it('schedules a round robin without advancing a bye or auto-awarding medals', async () => {
    prisma.tournamentCategory.findFirst.mockResolvedValue(
      cat('rr', { format: 'ROUND_ROBIN' }),
    );
    prisma.tournamentMatch.findMany.mockResolvedValue([]);
    prisma.tournamentEntry.findMany.mockResolvedValueOnce([
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
    ]);

    await service.generateBracket('d1', 't1', 'rr', 'prof');

    const rows = (
      (prisma.tournamentMatch.createMany.mock.calls as unknown[][])[0][0] as {
        data: Array<{
          round: number;
          position: number;
          winnerEntryId: string | null;
        }>;
      }
    ).data;
    expect(rows).toHaveLength(3);
    expect(rows.map((row: { round: number }) => row.round)).toEqual([1, 2, 3]);
    expect(
      rows.every(
        (row: { winnerEntryId: string | null }) => row.winnerEntryId === null,
      ),
    ).toBe(true);
    expect(prisma.tournamentEntry.updateMany).toHaveBeenCalledWith({
      where: { categoryId: 'rr' },
      data: { place: null },
    });
  });

  it('records the final and hands out gold, silver and bronze', async () => {
    const rows = [
      {
        id: 'm1',
        categoryId: 'k',
        round: 1,
        slot: 0,
        akaEntryId: 'a',
        aoEntryId: 'b',
        winnerEntryId: 'a',
      },
      {
        id: 'm2',
        categoryId: 'k',
        round: 1,
        slot: 1,
        akaEntryId: 'c',
        aoEntryId: 'd',
        winnerEntryId: 'd',
      },
      {
        id: 'm3',
        categoryId: 'k',
        round: 2,
        slot: 0,
        akaEntryId: 'a',
        aoEntryId: 'd',
        winnerEntryId: null,
      },
    ];
    prisma.tournamentMatch.findFirst.mockResolvedValue(rows[2]);
    prisma.tournamentCategory.findFirst.mockResolvedValue(cat('k'));
    prisma.tournamentMatch.findMany.mockResolvedValue(rows);
    prisma.tournamentEntry.findMany.mockResolvedValueOnce([
      { id: 'a', place: null },
      { id: 'b', place: 3 },
      { id: 'c', place: 3 },
      { id: 'd', place: null },
    ]);

    await service.setMatchResult('d1', 't1', 'm3', 'prof', {
      winnerEntryId: 'd',
      akaScore: '1',
      aoScore: '3',
    });

    expect(prisma.tournamentMatch.update).toHaveBeenCalledWith({
      where: { id: 'm3' },
      data: {
        akaEntryId: 'a',
        aoEntryId: 'd',
        winnerEntryId: 'd',
        akaScore: '1',
        aoScore: '3',
        operationStatus: 'FINISHED',
      },
    });
    expect(prisma.tournamentEntry.update).toHaveBeenCalledWith({
      where: { id: 'd' },
      data: { place: 1 },
    });
    expect(prisma.tournamentEntry.update).toHaveBeenCalledWith({
      where: { id: 'a' },
      data: { place: 2 },
    });
    expect(prisma.tournamentEntry.update).toHaveBeenCalledTimes(2);
  });

  it('explains a winner who is not in the match', async () => {
    const rows = [
      {
        id: 'm1',
        categoryId: 'k',
        round: 1,
        slot: 0,
        akaEntryId: 'a',
        aoEntryId: 'b',
        winnerEntryId: null,
      },
    ];
    prisma.tournamentMatch.findFirst.mockResolvedValue(rows[0]);
    prisma.tournamentCategory.findFirst.mockResolvedValue(cat('k'));
    prisma.tournamentMatch.findMany.mockResolvedValue(rows);
    await expect(
      service.setMatchResult('d1', 't1', 'm1', 'prof', { winnerEntryId: 'z' }),
    ).rejects.toThrow('Ese competidor no está en este combate');
  });

  it('discards an undecided bracket when a competitor leaves the category', async () => {
    prisma.tournamentEntry.findFirst.mockResolvedValue({
      id: 'a',
      categoryId: 'k',
    });
    prisma.tournamentMatch.findMany.mockResolvedValue([
      {
        round: 1,
        slot: 0,
        akaEntryId: 'a',
        aoEntryId: 'b',
        winnerEntryId: null,
      },
    ]);
    await service.removeEntry('d1', 't1', 'a', 'prof');
    expect(prisma.tournamentMatch.deleteMany).toHaveBeenCalledWith({
      where: { categoryId: 'k' },
    });
    expect(prisma.tournamentEntry.delete).toHaveBeenCalledWith({
      where: { id: 'a' },
    });
  });

  it("lists a student's results with the medal count", async () => {
    prisma.tournamentEntry.findMany.mockResolvedValueOnce([
      {
        id: 'e1',
        place: 1,
        resultNote: null,
        tournament: {
          id: 't1',
          title: 'Copa',
          date: tournament.date,
          place: null,
          dojo: { name: 'Shodan' },
        },
        category: { name: 'Kata infantil', discipline: 'KATA' },
      },
      {
        id: 'e2',
        place: 3,
        resultNote: null,
        tournament: {
          id: 't1',
          title: 'Copa',
          date: tournament.date,
          place: null,
          dojo: { name: 'Shodan' },
        },
        category: { name: 'Kumite -40', discipline: 'KUMITE' },
      },
    ]);
    const out = await service.myResults('ana');
    expect(out.medals).toEqual({ gold: 1, silver: 0, bronze: 1 });
    expect(out.results[0]).toMatchObject({
      title: 'Copa',
      date: '2026-10-18',
      category: 'Kata infantil',
      place: 1,
    });
  });
  it('scopes live student calls to their own entries', async () => {
    prisma.tournamentEntry.findMany.mockResolvedValue([{ id: 'own-entry' }]);
    prisma.tournamentMatch.findMany.mockResolvedValue([]);
    await service.myCalls('student');
    expect(prisma.tournamentEntry.findMany).toHaveBeenCalledWith({
      where: { userId: 'student' },
      select: { id: true },
    });
    expect(prisma.tournamentMatch.findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({
          OR: [
            { akaEntryId: { in: ['own-entry'] } },
            { aoEntryId: { in: ['own-entry'] } },
          ],
          operationStatus: { in: ['CALLED', 'IN_PROGRESS'] },
          winnerEntryId: null,
        }),
      }),
    );
  });
  it('checks school authorization before entering live operation', async () => {
    authz.assertInstructorInDojo.mockRejectedValueOnce(new Error('forbidden'));
    await expect(
      service.operateMatch('d1', 't1', 'm1', 'stranger', {
        operationStatus: 'CALLED',
      }),
    ).rejects.toThrow('forbidden');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
