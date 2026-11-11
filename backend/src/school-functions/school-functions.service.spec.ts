import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { matching } from '../../test/matchers';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { TournamentsService } from '../tournaments/tournaments.service';
import { FUNCTION_AGREEMENT_VERSION } from './function-access';
import { SchoolFunctionsService } from './school-functions.service';
import type { SaveFunctionDto } from './school-functions.dto';

describe('school function assignments and isolated workspace', () => {
  const now = new Date('2026-10-27T15:00:00Z');
  const adult = {
    id: 'target',
    birthDate: new Date('1980-01-01'),
    accessMode: 'INDEPENDENT',
    emailVerifiedAt: now,
    processorAgreementAcceptedAt: now,
    processorAgreementVersion: FUNCTION_AGREEMENT_VERSION,
  };
  const version = '69a593d9-f10f-4742-aec0-5c96d602751c';
  const input: SaveFunctionDto = {
    email: ' TARGET@example.test ',
    kind: 'AUDITOR',
    startDate: '2026-10-27',
    endDate: null,
    expectedVersion: null,
  };
  const grant = () => ({
    id: 'grant',
    dojoId: 'school',
    userId: 'target',
    kind: 'AUDITOR',
    startDate: new Date('2026-10-27'),
    endDate: null,
    tournamentId: null,
    tatami: null,
    revokedAt: null,
    version,
    user: { id: 'target', name: 'Persona', email: 'target@example.test' },
    tournament: null,
  });
  const db = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    user: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
    dojoMembership: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    scopedAccessGrant: { count: jest.fn() },
    schoolFunctionGrant: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    tournament: { findFirst: jest.fn() },
    classSlot: { findMany: jest.fn(), findFirst: jest.fn() },
    ledgerEntry: { findMany: jest.fn() },
    dojo: { findUniqueOrThrow: jest.fn() },
    auditEvent: { create: jest.fn(), findMany: jest.fn() },
    schoolQuickRecord: {
      findUnique: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
    },
  };
  const tournaments = { setDelegatedResult: jest.fn() };
  let service: SchoolFunctionsService;
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(now);
    db.$transaction.mockImplementation(
      (fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
        fn(db as unknown as Prisma.TransactionClient),
    );
    db.user.findUnique.mockImplementation(
      ({ where }: { where: { email?: string } }) =>
        Promise.resolve(where.email ? { id: 'target' } : adult),
    );
    db.user.findUniqueOrThrow.mockResolvedValue(adult);
    db.dojoMembership.findUnique.mockResolvedValue({ role: 'PROFESSOR' });
    db.dojoMembership.findMany.mockResolvedValue([]);
    db.dojoMembership.findFirst.mockResolvedValue({ id: 'student-member' });
    db.schoolFunctionGrant.findMany.mockResolvedValue([]);
    db.scopedAccessGrant.count.mockResolvedValue(0);
    db.schoolFunctionGrant.findUnique.mockResolvedValue(null);
    db.schoolFunctionGrant.findFirst.mockResolvedValue(grant());
    db.schoolFunctionGrant.create.mockResolvedValue(grant());
    db.schoolFunctionGrant.update.mockResolvedValue(grant());
    db.tournament.findFirst.mockResolvedValue({
      id: 'tournament',
      hosted: true,
    });
    db.ledgerEntry.findMany.mockResolvedValue([]);
    db.dojo.findUniqueOrThrow.mockResolvedValue({ name: 'Escuela de prueba' });
    db.auditEvent.findMany.mockResolvedValue([]);
    db.schoolQuickRecord.findUnique.mockResolvedValue(null);
    db.schoolQuickRecord.create.mockResolvedValue({ id: 'request' });
    tournaments.setDelegatedResult.mockResolvedValue({ received: true });
    service = new SchoolFunctionsService(
      db as unknown as PrismaService,
      {} as AuthorizationService,
      tournaments as unknown as TournamentsService,
    );
  });
  afterEach(() => jest.useRealTimers());
  it('reports academic-only assignments without granting school management', async () => {
    db.scopedAccessGrant.count.mockResolvedValue(1);
    db.user.findUniqueOrThrow.mockResolvedValue({
      ...adult,
      processorAgreementAcceptedAt: null,
    });
    await expect(service.mine('target')).resolves.toMatchObject({
      academicAssignments: 1,
      requiresAgreement: true,
      assignments: [],
    });
    expect(db.scopedAccessGrant.count).toHaveBeenCalledWith({
      where: {
        userId: 'target',
        revokedAt: null,
        approvalStatus: 'APPROVED',
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    });
    expect(db.schoolFunctionGrant.create).not.toHaveBeenCalled();
  });
  it('assigns a function to an existing verified adult without changing the global role or membership', async () => {
    await expect(service.save('school', 'owner', input)).resolves.toEqual({
      id: 'grant',
      version,
    });
    expect(db.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'target@example.test' },
      select: { id: true },
    });
    expect(db.schoolFunctionGrant.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        dojoId: 'school',
        userId: 'target',
        kind: 'AUDITOR',
        scopeKey: '',
        startDate: new Date('2026-10-27'),
        createdById: 'owner',
      }),
    });
    expect(db.auditEvent.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        action: 'FUNCTION_ASSIGNED',
        actorId: 'owner',
      }),
    });
  });
  it('does not let a coordinator grant more access to any account', async () => {
    db.dojoMembership.findUnique.mockResolvedValue(null);
    db.schoolFunctionGrant.findMany.mockResolvedValue([
      { ...grant(), kind: 'COORDINATOR' },
    ]);
    await expect(
      service.save('school', 'coordinator', input),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.schoolFunctionGrant.create).not.toHaveBeenCalled();
  });
  it('rejects accounts without an owner membership or applicable grant', async () => {
    db.dojoMembership.findUnique.mockResolvedValue(null);
    await expect(service.list('school', 'outsider')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      service.save('school', 'outsider', input),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('requires an existing verified adult account and never creates a password', async () => {
    db.user.findUnique.mockResolvedValue(null);
    await expect(service.save('school', 'owner', input)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    db.user.findUnique.mockImplementation(
      ({ where }: { where: { email?: string } }) =>
        Promise.resolve(
          where.email
            ? { id: 'target' }
            : { ...adult, birthDate: new Date('2016-01-01') },
        ),
    );
    await expect(service.save('school', 'owner', input)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
  it.each([
    { startDate: '2026-10-26' },
    { startDate: '2027-12-01' },
    { endDate: '2026-10-26' },
    { tournamentId: 'tournament' },
    { tatami: '1' },
    { kind: 'TOURNAMENT_JUDGE' as const },
    {
      kind: 'TOURNAMENT_JUDGE' as const,
      tournamentId: 'tournament',
      endDate: '2027-12-01',
    },
  ])('rejects invalid scope or assignment dates %j', async (patch) => {
    await expect(
      service.save('school', 'owner', { ...input, ...patch }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.schoolFunctionGrant.create).not.toHaveBeenCalled();
  });
  it('binds a judge to a tournament hosted by the same school and requires an end date', async () => {
    const judge: SaveFunctionDto = {
      ...input,
      kind: 'TOURNAMENT_JUDGE',
      tournamentId: 'tournament',
      endDate: '2026-11-02',
      tatami: '1',
    };
    await service.save('school', 'owner', judge);
    expect(db.tournament.findFirst).toHaveBeenCalledWith({
      where: { id: 'tournament', dojoId: 'school', hosted: true },
      select: { id: true },
    });
    expect(db.schoolFunctionGrant.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        kind: 'TOURNAMENT_JUDGE',
        scopeKey: 'tournament',
        tatami: '1',
      }),
    });
    db.tournament.findFirst.mockResolvedValue(null);
    await expect(service.save('school', 'owner', judge)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
  it('does not overwrite a function edited by another device', async () => {
    db.schoolFunctionGrant.findUnique.mockResolvedValue(grant());
    await expect(service.save('school', 'owner', input)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(db.schoolFunctionGrant.update).not.toHaveBeenCalled();
    await service.save('school', 'owner', {
      ...input,
      expectedVersion: version,
    });
    expect(db.schoolFunctionGrant.update).toHaveBeenCalledWith({
      where: { id: 'grant' },
      data: matching.objectContaining({ version: matching.any(String) }),
    });
  });
  it('scopes revocation to the school and current version', async () => {
    await service.revoke('school', 'owner', 'grant', {
      expectedVersion: version,
    });
    expect(db.schoolFunctionGrant.findFirst).toHaveBeenCalledWith({
      where: { id: 'grant', dojoId: 'school' },
    });
    expect(db.schoolFunctionGrant.update).toHaveBeenCalledWith({
      where: { id: 'grant' },
      data: matching.objectContaining({ revokedAt: now }),
    });
    await expect(
      service.revoke('school', 'owner', 'grant', { expectedVersion: 'old' }),
    ).rejects.toBeInstanceOf(ConflictException);
    db.schoolFunctionGrant.findFirst.mockResolvedValue(null);
    await expect(
      service.revoke('other-school', 'owner', 'grant', {
        expectedVersion: version,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
  it('lets an auditor consult a bounded report without exposing student health or family data', async () => {
    db.dojoMembership.findUnique.mockResolvedValue(null);
    db.schoolFunctionGrant.findMany.mockResolvedValue([grant()]);
    db.auditEvent.findMany.mockResolvedValue([
      {
        id: 'visible',
        actor: {
          id: 'instructor',
          name: 'Docente',
          dojoMemberships: [{ id: 'member' }],
        },
      },
      {
        id: 'private',
        actor: { id: 'outside', name: 'Cuenta privada', dojoMemberships: [] },
      },
    ]);
    const result = await service.audit(
      'school',
      'auditor',
      '2026-10-01',
      '2026-10-27',
    );
    expect(db.ledgerEntry.findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: {
          dojoId: 'school',
          occurredOn: {
            gte: new Date('2026-10-01'),
            lte: new Date('2026-10-27'),
          },
        },
        take: 2001,
      }),
    );
    expect(db.auditEvent.findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({
          createdAt: {
            gte: new Date('2026-10-01T03:00:00Z'),
            lt: new Date('2026-10-28T03:00:00Z'),
          },
        }),
      }),
    );
    expect(result).toMatchObject({
      dojoName: 'Escuela de prueba',
      activity: [
        { id: 'visible', actorName: 'Docente' },
        { id: 'private', actorName: null },
      ],
    });
    await expect(
      service.note('school', 'auditor', {
        requestId: 'r',
        studentId: 's',
        date: '2026-10-27',
        kind: 'OBSERVATION',
        note: 'Observación',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('filters an external judge board down to assigned matches and their competitors', async () => {
    db.dojoMembership.findUnique.mockResolvedValue(null);
    db.schoolFunctionGrant.findMany.mockResolvedValue([
      {
        ...grant(),
        kind: 'TOURNAMENT_JUDGE',
        tournamentId: 'tournament',
        tatami: '1',
      },
    ]);
    db.tournament.findFirst.mockResolvedValue({
      id: 'tournament',
      title: 'Copa',
      date: now,
      categories: [
        {
          id: 'category',
          name: 'Kumite',
          discipline: 'KUMITE',
          matches: [
            { id: 'match1', tatami: '1', akaEntryId: 'a', aoEntryId: 'b' },
            { id: 'match2', tatami: '2', akaEntryId: 'c', aoEntryId: 'd' },
          ],
        },
      ],
      entries: [
        { id: 'a', name: 'A', screenNumber: 1 },
        { id: 'b', name: 'B', screenNumber: 2 },
        { id: 'c', name: 'C', screenNumber: 3 },
        { id: 'd', name: 'D', screenNumber: 4 },
      ],
    });
    const board = await service.judgeBoard('school', 'judge', 'tournament');
    expect(board.categories[0].matches.map((match) => match.id)).toEqual([
      'match1',
    ]);
    expect(board.entries.map((entry) => entry.id)).toEqual(['a', 'b']);
  });
  it('refuses a judge board without an active assignment', async () => {
    db.dojoMembership.findUnique.mockResolvedValue(null);
    await expect(
      service.judgeBoard('school', 'outsider', 'tournament'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('preserves explicit delegation rather than returning the full tournament after a result', async () => {
    const body = {
      requestId: 'request',
      winnerEntryId: 'winner',
      note: 'Decisión revisada',
      expectedVersion: 3,
    };
    await expect(
      service.result('school', 'judge', 'tournament', 'match', body),
    ).resolves.toEqual({ received: true });
    expect(tournaments.setDelegatedResult).toHaveBeenCalledWith(
      'school',
      'tournament',
      'match',
      'judge',
      body,
    );
  });
  it('does not turn a repeated quick observation into a duplicate record', async () => {
    const body = {
      requestId: 'request',
      studentId: 'student',
      date: '2026-10-27',
      kind: 'OBSERVATION' as const,
      note: 'Observación de clase',
    };
    const hash = createHash('sha256')
      .update(
        JSON.stringify({
          ...body,
          note: body.note.trim(),
          dojoId: 'school',
          actorId: 'teacher',
        }),
      )
      .digest('hex');
    db.schoolQuickRecord.findUnique.mockResolvedValue({
      id: 'request',
      payloadHash: hash,
    });
    await expect(service.note('school', 'teacher', body)).resolves.toEqual({
      id: 'request',
    });
    expect(db.schoolQuickRecord.create).not.toHaveBeenCalled();
    await expect(
      service.note('school', 'teacher', { ...body, note: 'Otro contenido' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
