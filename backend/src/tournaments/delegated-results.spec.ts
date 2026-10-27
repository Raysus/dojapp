import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TournamentFormat } from '@prisma/client';
import { createHash } from 'node:crypto';
import { matching } from '../../test/matchers';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { FUNCTION_AGREEMENT_VERSION } from '../school-functions/function-access';
import { TournamentsService } from './tournaments.service';

describe('delegated tournament results preserve authorization and legacy behavior', () => {
  const now = new Date('2026-10-27T15:00:00Z');
  const body = {
    requestId: 'request',
    winnerEntryId: 'aka',
    note: 'Decisión revisada por el juez',
    expectedVersion: 3,
  };
  const match = () => ({
    id: 'match',
    categoryId: 'category',
    round: 1,
    slot: 0,
    akaEntryId: 'aka',
    aoEntryId: 'ao',
    winnerEntryId: null,
    akaScore: null,
    aoScore: null,
    tatami: '1',
    refereeState: null,
    refereeVersion: 3,
    operationStatus: 'IN_PROGRESS',
  });
  const hash = () =>
    createHash('sha256')
      .update(
        JSON.stringify({
          winnerEntryId: body.winnerEntryId,
          note: body.note.trim(),
          expectedVersion: body.expectedVersion,
        }),
      )
      .digest('hex');
  const db = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    tournament: { findFirst: jest.fn() },
    tournamentCategory: { findFirst: jest.fn() },
    tournamentMatch: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    tournamentEntry: { findMany: jest.fn(), update: jest.fn() },
    tournamentDeskEvent: { findUnique: jest.fn(), create: jest.fn() },
    dojoMembership: { findUnique: jest.fn() },
    user: { findUnique: jest.fn() },
    schoolFunctionGrant: { findMany: jest.fn() },
  };
  const authz = { assertInstructorInDojo: jest.fn() };
  let service: TournamentsService;
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(now);
    db.$transaction.mockImplementation(
      (fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
        fn(db as unknown as Prisma.TransactionClient),
    );
    db.tournament.findFirst.mockResolvedValue({ id: 'tournament' });
    db.tournamentCategory.findFirst.mockResolvedValue({
      id: 'category',
      format: TournamentFormat.SINGLE_ELIMINATION,
    });
    db.tournamentMatch.findFirst.mockResolvedValue(match());
    db.tournamentMatch.findMany.mockResolvedValue([match()]);
    db.tournamentEntry.findMany.mockResolvedValue([
      { id: 'aka', place: null },
      { id: 'ao', place: null },
    ]);
    db.dojoMembership.findUnique.mockResolvedValue(null);
    db.user.findUnique.mockResolvedValue({
      birthDate: new Date('1980-01-01'),
      accessMode: 'INDEPENDENT',
      emailVerifiedAt: now,
      processorAgreementAcceptedAt: now,
      processorAgreementVersion: FUNCTION_AGREEMENT_VERSION,
    });
    db.schoolFunctionGrant.findMany.mockResolvedValue([
      { kind: 'TOURNAMENT_JUDGE', tatami: '1' },
    ]);
    db.tournamentDeskEvent.findUnique.mockResolvedValue(null);
    service = new TournamentsService(
      db as unknown as PrismaService,
      authz as unknown as AuthorizationService,
    );
  });
  afterEach(() => jest.useRealTimers());

  it('confirms a scoped live match once and returns only a receipt', async () => {
    await expect(
      service.setDelegatedResult(
        'school',
        'tournament',
        'match',
        'judge',
        body,
      ),
    ).resolves.toEqual({ received: true });
    expect(db.tournament.findFirst).toHaveBeenCalledWith({
      where: { id: 'tournament', dojoId: 'school', hosted: true },
      select: { id: true },
    });
    expect(db.tournamentMatch.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'match',
        category: {
          tournamentId: 'tournament',
          tournament: { dojoId: 'school' },
        },
      },
    });
    expect(db.schoolFunctionGrant.findMany).toHaveBeenCalledWith({
      where: matching.objectContaining({
        dojoId: 'school',
        userId: 'judge',
        tournamentId: 'tournament',
        revokedAt: null,
        kind: { in: ['TOURNAMENT_JUDGE'] },
      }),
    });
    expect(db.tournamentMatch.update).toHaveBeenCalledWith({
      where: { id: 'match' },
      data: matching.objectContaining({
        winnerEntryId: 'aka',
        operationStatus: 'FINISHED',
      }),
    });
    expect(db.tournamentDeskEvent.create).toHaveBeenCalledWith({
      data: {
        matchId: 'match',
        actorId: 'judge',
        requestId: 'request',
        action: {
          action: 'DELEGATED_RESULT',
          payloadHash: hash(),
          note: body.note,
          winnerEntryId: 'aka',
        },
      },
    });
    expect(authz.assertInstructorInDojo).not.toHaveBeenCalled();
  });
  it('acknowledges an identical retry without changing a finished match or disclosing tournament data', async () => {
    db.tournamentMatch.findFirst.mockResolvedValue({
      ...match(),
      winnerEntryId: 'aka',
      refereeVersion: 4,
      operationStatus: 'FINISHED',
    });
    db.tournamentDeskEvent.findUnique.mockResolvedValue({
      actorId: 'judge',
      matchId: 'match',
      action: { payloadHash: hash() },
    });
    await expect(
      service.setDelegatedResult(
        'school',
        'tournament',
        'match',
        'judge',
        body,
      ),
    ).resolves.toEqual({ received: true });
    expect(db.tournamentMatch.update).not.toHaveBeenCalled();
    expect(db.tournamentEntry.findMany).not.toHaveBeenCalled();
    expect(db.tournamentDeskEvent.create).not.toHaveBeenCalled();
  });
  it.each([
    { actorId: 'other' },
    { matchId: 'other' },
    { action: { payloadHash: 'different' } },
  ])(
    'rejects reuse of a request id with a different actor, match or payload: %j',
    async (patch) => {
      db.tournamentDeskEvent.findUnique.mockResolvedValue({
        actorId: 'judge',
        matchId: 'match',
        action: { payloadHash: hash() },
        ...patch,
      });
      await expect(
        service.setDelegatedResult(
          'school',
          'tournament',
          'match',
          'judge',
          body,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(db.tournamentMatch.update).not.toHaveBeenCalled();
    },
  );
  it('rejects a tournament no longer hosted by this school even when a grant remains active', async () => {
    db.tournament.findFirst.mockResolvedValue(null);
    await expect(
      service.setDelegatedResult(
        'school',
        'tournament',
        'match',
        'judge',
        body,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.tournamentDeskEvent.findUnique).not.toHaveBeenCalled();
    expect(db.tournamentMatch.update).not.toHaveBeenCalled();
  });
  it.each(['revoked', 'wrong-tatami'])(
    'does not accept a result after the assignment becomes %s, including retries',
    async (reason) => {
      db.schoolFunctionGrant.findMany.mockResolvedValue(
        reason === 'revoked' ? [] : [{ kind: 'TOURNAMENT_JUDGE', tatami: '2' }],
      );
      db.tournamentDeskEvent.findUnique.mockResolvedValue({
        actorId: 'judge',
        matchId: 'match',
        action: { payloadHash: hash() },
      });
      await expect(
        service.setDelegatedResult(
          'school',
          'tournament',
          'match',
          'judge',
          body,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(db.tournamentDeskEvent.findUnique).not.toHaveBeenCalled();
      expect(db.tournamentMatch.update).not.toHaveBeenCalled();
    },
  );
  it('does not locate a match from another school or tournament', async () => {
    db.tournamentMatch.findFirst.mockResolvedValue(null);
    await expect(
      service.setDelegatedResult(
        'other-school',
        'tournament',
        'match',
        'judge',
        body,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(db.tournamentMatch.update).not.toHaveBeenCalled();
  });
  it.each([{ refereeVersion: 4 }, { winnerEntryId: 'ao' }])(
    'rejects a stale or previously decided match: %j',
    async (patch) => {
      db.tournamentMatch.findFirst.mockResolvedValue({ ...match(), ...patch });
      await expect(
        service.setDelegatedResult(
          'school',
          'tournament',
          'match',
          'judge',
          body,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(db.tournamentMatch.update).not.toHaveBeenCalled();
    },
  );
  it('requires the organizer to start the match before the delegated result', async () => {
    db.tournamentMatch.findFirst.mockResolvedValue({
      ...match(),
      operationStatus: 'PENDING',
    });
    await expect(
      service.setDelegatedResult(
        'school',
        'tournament',
        'match',
        'judge',
        body,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.tournamentMatch.update).not.toHaveBeenCalled();
  });
  it('rejects an unrelated winner and a missing explanation before writing', async () => {
    await expect(
      service.setDelegatedResult('school', 'tournament', 'match', 'judge', {
        ...body,
        winnerEntryId: 'outsider',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.setDelegatedResult('school', 'tournament', 'match', 'judge', {
        ...body,
        note: '  ',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.tournamentMatch.update).not.toHaveBeenCalled();
  });
  it('preserves existing instructor result editing without imposing delegated status or hosted checks', async () => {
    db.tournamentMatch.findFirst.mockResolvedValue({
      ...match(),
      operationStatus: 'PENDING',
    });
    const detail = { id: 'tournament', title: 'Copa de la escuela' };
    const readDetail = jest
      .spyOn(
        service as unknown as {
          readDetail(dojoId: string, id: string): Promise<unknown>;
        },
        'readDetail',
      )
      .mockResolvedValue(detail);
    await expect(
      service.setMatchResult('school', 'tournament', 'match', 'teacher', {
        winnerEntryId: 'aka',
      }),
    ).resolves.toEqual(detail);
    expect(authz.assertInstructorInDojo).toHaveBeenCalledWith(
      'teacher',
      'school',
    );
    expect(db.tournament.findFirst).not.toHaveBeenCalled();
    expect(db.schoolFunctionGrant.findMany).not.toHaveBeenCalled();
    expect(db.tournamentDeskEvent.create).not.toHaveBeenCalled();
    expect(readDetail).toHaveBeenCalledWith('school', 'tournament');
  });
});
