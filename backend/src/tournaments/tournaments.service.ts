import { assertJudgeAccess } from '../school-functions/function-access';
import { JudgeResultDto } from '../school-functions/school-functions.dto';
import { createHash } from 'node:crypto';
import { randomUUID } from 'crypto';
import { remainingTime, RefereeState } from './tournament-desk.service';
import { assertParticipation } from '../authorization/student-access';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DojoRole,
  Prisma,
  TournamentFormat,
  TournamentMatch,
} from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { emptyToNull } from '../events/events.util';
import { parseDay } from '../finance/finance.util';
import { ageOn } from '../grade-rules/grade-rules.logic';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddEntriesDto,
  CategoryDto,
  CreateTournamentDto,
  MatchResultDto,
  MatchOperationDto,
  UpdateEntryDto,
  UpdateTournamentDto,
} from './dto/tournaments.dto';
import {
  BracketMatch,
  buildBracket,
  buildRoundRobin,
  placements,
  setRoundRobinWinner,
  setWinner,
  shuffled,
  suggestCategory,
} from './tournaments.logic';
import { assertMatchOperation } from './tournament-operations';
import { nowInChile } from '../schedule/schedule.util';

const day = (date: Date) => date.toISOString().slice(0, 10);

export type Medals = { gold: number; silver: number; bronze: number };

export function countMedals(entries: Array<{ place: number | null }>): Medals {
  return {
    gold: entries.filter((e) => e.place === 1).length,
    silver: entries.filter((e) => e.place === 2).length,
    bronze: entries.filter((e) => e.place === 3).length,
  };
}

const toBracket = (m: TournamentMatch): BracketMatch => ({
  round: m.round,
  slot: m.slot,
  aka: m.akaEntryId,
  ao: m.aoEntryId,
  winner: m.winnerEntryId,
});

const isAutoBye = (m: TournamentMatch) =>
  m.round === 1 && Boolean(m.akaEntryId) && !m.aoEntryId;

@Injectable()
export class TournamentsService {
  random: () => number = Math.random;

  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async list(dojoId: string, requesterId: string) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const rows = await this.prisma.tournament.findMany({
      where: { dojoId },
      orderBy: { date: 'desc' },
      include: {
        entries: {
          where: { userId: { not: null } },
          select: { userId: true, place: true },
        },
        _count: { select: { categories: true } },
      },
    });
    return rows.map((t) => ({
      id: t.id,
      title: t.title,
      date: day(t.date),
      place: t.place,
      hosted: t.hosted,
      categories: t._count.categories,
      competitors: new Set(t.entries.map((e) => e.userId)).size,
      medals: countMedals(t.entries),
    }));
  }

  async create(dojoId: string, requesterId: string, dto: CreateTournamentDto) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const created = await this.prisma.tournament.create({
      data: {
        dojoId,
        title: dto.title.trim(),
        date: parseDay(dto.date),
        place: emptyToNull(dto.place),
        hosted: dto.hosted ?? false,
        notes: dto.notes?.trim() ?? '',
        createdById: requesterId,
      },
    });
    return { id: created.id };
  }

  async update(
    dojoId: string,
    id: string,
    requesterId: string,
    dto: UpdateTournamentDto,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.owned(dojoId, id);
    await this.prisma.tournament.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.date !== undefined ? { date: parseDay(dto.date) } : {}),
        ...(dto.place !== undefined ? { place: emptyToNull(dto.place) } : {}),
        ...(dto.hosted !== undefined ? { hosted: dto.hosted } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes.trim() } : {}),
      },
    });
    return this.readDetail(dojoId, id);
  }

  async remove(dojoId: string, id: string, requesterId: string) {
    await this.authz.assertProfessorInDojo(requesterId, dojoId);
    await this.owned(dojoId, id);
    if (
      await this.prisma.tournamentDeskEvent.count({
        where: { match: { category: { tournamentId: id } } },
      })
    )
      throw new BadRequestException(
        'Este torneo tiene historial de arbitraje y no se puede borrar.',
      );
    await this.prisma.tournament.delete({ where: { id } });
    return { ok: true };
  }

  async detail(dojoId: string, id: string, requesterId: string) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    return this.readDetail(dojoId, id);
  }

  async addCategory(
    dojoId: string,
    id: string,
    requesterId: string,
    dto: CategoryDto,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.owned(dojoId, id);
    const count = await this.prisma.tournamentCategory.count({
      where: { tournamentId: id },
    });
    await this.prisma.tournamentCategory.create({
      data: { tournamentId: id, sortOrder: count, ...this.categoryData(dto) },
    });
    return this.readDetail(dojoId, id);
  }

  async updateCategory(
    dojoId: string,
    id: string,
    categoryId: string,
    requesterId: string,
    dto: CategoryDto,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.category(dojoId, id, categoryId);
    if (
      await this.prisma.tournamentDeskEvent.count({
        where: { match: { categoryId } },
      })
    )
      throw new BadRequestException(
        'Esta categoría ya tiene actividad de arbitraje y conserva sus reglas.',
      );
    await this.prisma.tournamentCategory.update({
      where: { id: categoryId },
      data: this.categoryData(dto),
    });
    return this.readDetail(dojoId, id);
  }

  async removeCategory(
    dojoId: string,
    id: string,
    categoryId: string,
    requesterId: string,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.category(dojoId, id, categoryId);
    if (
      await this.prisma.tournamentDeskEvent.count({
        where: { match: { categoryId } },
      })
    )
      throw new BadRequestException(
        'Esta categoría tiene historial de arbitraje y no se puede borrar.',
      );
    await this.prisma.$transaction([
      this.prisma.tournamentEntry.updateMany({
        where: { categoryId },
        data: { place: null },
      }),
      this.prisma.tournamentCategory.delete({ where: { id: categoryId } }),
    ]);
    return this.readDetail(dojoId, id);
  }

  async addEntries(
    dojoId: string,
    id: string,
    requesterId: string,
    dto: AddEntriesDto,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const tournament = await this.owned(dojoId, id);
    if (dto.categoryId) await this.category(dojoId, id, dto.categoryId);

    if (dto.guest) {
      if (!tournament.hosted) {
        throw new BadRequestException(
          'Los competidores de otros clubes solo se inscriben en torneos que organizas',
        );
      }
      await this.prisma.tournamentEntry.create({
        data: {
          tournamentId: id,
          categoryId: dto.categoryId ?? null,
          name: dto.guest.name.trim(),
          clubName: emptyToNull(dto.guest.clubName),
          gender: dto.gender ?? null,
          weightKg: dto.weightKg ?? null,
        },
      });
    }

    const userIds = [...new Set(dto.userIds ?? [])];
    if (userIds.length) {
      const single = userIds.length === 1;
      const [members, grades, categories, existing] = await Promise.all([
        this.prisma.dojoMembership.findMany({
          where: { dojoId, role: DojoRole.STUDENT, userId: { in: userIds } },
          select: {
            user: { select: { id: true, name: true, birthDate: true } },
          },
        }),
        this.prisma.studentGrade.findMany({
          where: { dojoId, userId: { in: userIds } },
          select: { userId: true, grade: { select: { order: true } } },
        }),
        this.prisma.tournamentCategory.findMany({
          where: { tournamentId: id },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        }),
        this.prisma.tournamentEntry.findMany({
          where: { tournamentId: id, userId: { in: userIds } },
          select: { userId: true, categoryId: true },
        }),
      ]);
      if (members.length !== userIds.length) {
        throw new BadRequestException(
          'Hay alumnos que no pertenecen a esta escuela',
        );
      }
      const orderByUser = new Map(grades.map((g) => [g.userId, g.grade.order]));
      const data: Prisma.TournamentEntryCreateManyInput[] = [];
      for (const { user } of members) {
        const categoryId =
          dto.categoryId ??
          suggestCategory(categories, {
            age: user.birthDate ? ageOn(user.birthDate, tournament.date) : null,
            weightKg: single ? (dto.weightKg ?? null) : null,
            gradeOrder: orderByUser.get(user.id) ?? null,
            gender: single ? (dto.gender ?? null) : null,
          });
        if (
          existing.some(
            (e) => e.userId === user.id && e.categoryId === categoryId,
          )
        )
          continue;
        data.push({
          tournamentId: id,
          categoryId,
          userId: user.id,
          name: user.name,
          gender: single ? (dto.gender ?? null) : null,
          weightKg: single ? (dto.weightKg ?? null) : null,
        });
      }
      if (data.length)
        await this.prisma.$transaction(async (tx) => {
          await assertParticipation(
            tx,
            dojoId,
            data.map((item) => item.userId!).filter(Boolean),
          );
          await tx.tournamentEntry.createMany({ data });
        });
    }
    return this.readDetail(dojoId, id);
  }

  async updateEntry(
    dojoId: string,
    id: string,
    entryId: string,
    requesterId: string,
    dto: UpdateEntryDto,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const entry = await this.entry(dojoId, id, entryId);
    if (dto.categoryId !== undefined && dto.categoryId !== entry.categoryId) {
      if (dto.categoryId) await this.category(dojoId, id, dto.categoryId);
      await this.releaseFromBracket(entry);
    }
    await this.prisma.tournamentEntry.update({
      where: { id: entryId },
      data: {
        ...(dto.categoryId !== undefined
          ? { categoryId: dto.categoryId || null }
          : {}),
        ...(dto.gender !== undefined ? { gender: dto.gender } : {}),
        ...(dto.weightKg !== undefined ? { weightKg: dto.weightKg } : {}),
        ...(dto.place !== undefined ? { place: dto.place } : {}),
        ...(dto.resultNote !== undefined
          ? { resultNote: emptyToNull(dto.resultNote) }
          : {}),
      },
    });
    return this.readDetail(dojoId, id);
  }

  async removeEntry(
    dojoId: string,
    id: string,
    entryId: string,
    requesterId: string,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    const entry = await this.entry(dojoId, id, entryId);
    await this.releaseFromBracket(entry);
    await this.prisma.tournamentEntry.delete({ where: { id: entryId } });
    return this.readDetail(dojoId, id);
  }

  async generateBracket(
    dojoId: string,
    id: string,
    categoryId: string,
    requesterId: string,
    force = false,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.category(dojoId, id, categoryId);
    const [current, entries] = await Promise.all([
      this.prisma.tournamentMatch.findMany({ where: { categoryId } }),
      this.prisma.tournamentEntry.findMany({
        where: { categoryId },
        select: { id: true },
      }),
    ]);
    if (!force && current.some((m) => m.winnerEntryId && !isAutoBye(m))) {
      throw new ConflictException(
        'La llave ya tiene resultados. Confirma si quieres sortearla de nuevo',
      );
    }
    if (entries.length < 2) {
      throw new BadRequestException(
        'Se necesitan al menos 2 competidores en la categoría',
      );
    }
    const category = await this.category(dojoId, id, categoryId);
    if (
      await this.prisma.tournamentDeskEvent.count({
        where: { match: { categoryId } },
      })
    )
      throw new BadRequestException(
        'Esta categoría tiene decisiones de mesa registradas. Conserva su historial y corrige los resultados desde la llave.',
      );
    const shuffledIds = shuffled(
      entries.map((e) => e.id),
      this.random,
    );
    const bracket =
      category.format === TournamentFormat.ROUND_ROBIN
        ? buildRoundRobin(shuffledIds)
        : buildBracket(shuffledIds);
    await this.prisma.$transaction([
      this.prisma.tournamentMatch.deleteMany({ where: { categoryId } }),
      this.prisma.tournamentMatch.createMany({
        data: bracket.map((m) => ({
          categoryId,
          round: m.round,
          slot: m.slot,
          akaEntryId: m.aka,
          aoEntryId: m.ao,
          winnerEntryId: m.winner,
        })),
      }),
      this.prisma.tournamentEntry.updateMany({
        where: { categoryId },
        data: { place: null },
      }),
    ]);
    return this.readDetail(dojoId, id);
  }

  async setMatchResult(
    dojoId: string,
    id: string,
    matchId: string,
    requesterId: string,
    dto: MatchResultDto,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.applyMatchResult(dojoId, id, matchId, requesterId, dto);
    return this.readDetail(dojoId, id);
  }
  async setDelegatedResult(
    dojoId: string,
    id: string,
    matchId: string,
    requesterId: string,
    body: JudgeResultDto,
  ) {
    if (body.note.trim().length < 3)
      throw new BadRequestException('Indica el fundamento del resultado.');
    await this.applyMatchResult(
      dojoId,
      id,
      matchId,
      requesterId,
      {
        winnerEntryId: body.winnerEntryId,
        expectedRefereeVersion: body.expectedVersion,
      },
      body,
    );
    return { received: true };
  }
  private async applyMatchResult(
    dojoId: string,
    id: string,
    matchId: string,
    requesterId: string,
    dto: MatchResultDto,
    delegate?: JudgeResultDto,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Tournament" WHERE "id" = ${id} AND "dojoId" = ${dojoId} FOR UPDATE`;
      const match = await tx.tournamentMatch.findFirst({
        where: {
          id: matchId,
          category: { tournamentId: id, tournament: { dojoId } },
        },
      });
      if (!match) throw new NotFoundException('Combate no encontrado');
      if (delegate) {
        if (
          !(await tx.tournament.findFirst({
            where: { id, dojoId, hosted: true },
            select: { id: true },
          }))
        )
          throw new ForbiddenException(
            'El torneo ya no está habilitado para arbitraje delegado.',
          );
        await tx.$queryRaw`SELECT "id" FROM "SchoolFunctionGrant" WHERE "dojoId"=${dojoId} AND "userId"=${requesterId} FOR SHARE`;
        await assertJudgeAccess(tx, dojoId, requesterId, id, match.tatami);
        const receipt = await tx.tournamentDeskEvent.findUnique({
          where: { requestId: delegate.requestId },
        });
        const payloadHash = createHash('sha256')
          .update(
            JSON.stringify({
              winnerEntryId: delegate.winnerEntryId,
              note: delegate.note.trim(),
              expectedVersion: delegate.expectedVersion,
            }),
          )
          .digest('hex');
        if (receipt) {
          if (
            receipt.actorId !== requesterId ||
            receipt.matchId !== matchId ||
            (receipt.action as { payloadHash?: string }).payloadHash !==
              payloadHash
          )
            throw new ConflictException(
              'El envío corresponde a otro resultado.',
            );
          return;
        }
        if (
          match.refereeVersion !== delegate.expectedVersion ||
          match.winnerEntryId
        )
          throw new ConflictException(
            'El combate cambió o ya tiene un resultado. Actualiza la mesa.',
          );
        if (match.operationStatus !== 'IN_PROGRESS')
          throw new BadRequestException(
            'El organizador debe iniciar el combate antes de confirmar el resultado.',
          );
      }

      if (
        match.refereeState &&
        dto.expectedRefereeVersion !== match.refereeVersion
      )
        throw new ConflictException(
          'La mesa cambió. Actualiza antes de confirmar el resultado.',
        );
      if (
        match.refereeState &&
        (dto.akaScore !== undefined || dto.aoScore !== undefined)
      )
        throw new BadRequestException(
          'Corrige los puntos desde la mesa de arbitraje, con su motivo.',
        );
      const category = await this.category(dojoId, id, match.categoryId);

      const [rows, entries] = await Promise.all([
        tx.tournamentMatch.findMany({
          where: { categoryId: match.categoryId },
        }),
        tx.tournamentEntry.findMany({
          where: { categoryId: match.categoryId },
          select: { id: true, place: true },
        }),
      ]);

      let next = rows.map(toBracket);
      if (dto.winnerEntryId !== undefined) {
        try {
          next =
            category.format === TournamentFormat.ROUND_ROBIN
              ? setRoundRobinWinner(
                  next,
                  match.round,
                  match.slot,
                  dto.winnerEntryId || null,
                )
              : setWinner(
                  next,
                  match.round,
                  match.slot,
                  dto.winnerEntryId || null,
                );
        } catch (err) {
          throw new BadRequestException(
            (err as Error).message === 'bye'
              ? 'Este competidor pasa directo a la siguiente ronda'
              : 'Ese competidor no está en este combate',
          );
        }
      }

      const ops: Prisma.PrismaPromise<unknown>[] = [];
      for (const row of rows) {
        const after = next.find(
          (m) => m.round === row.round && m.slot === row.slot,
        )!;
        const fightersChanged =
          after.aka !== row.akaEntryId || after.ao !== row.aoEntryId;
        if (fightersChanged && row.refereeState)
          throw new ConflictException(
            'Una ronda posterior ya tiene actividad de arbitraje. Revisa el resultado con el organizador antes de cambiar a sus participantes.',
          );
        const scores =
          row.id === matchId
            ? {
                ...(dto.akaScore !== undefined
                  ? { akaScore: emptyToNull(dto.akaScore) }
                  : {}),
                ...(dto.aoScore !== undefined
                  ? { aoScore: emptyToNull(dto.aoScore) }
                  : {}),
              }
            : fightersChanged
              ? { akaScore: null, aoScore: null }
              : {};
        if (row.refereeState && after.winner !== row.winnerEntryId)
          ops.push(
            tx.tournamentDeskEvent.create({
              data: {
                matchId: row.id,
                actorId: requesterId,
                requestId: randomUUID(),
                action: {
                  action: 'RESULT',
                  side:
                    after.winner === row.akaEntryId
                      ? 'AKA'
                      : after.winner === row.aoEntryId
                        ? 'AO'
                        : null,
                  note: after.winner
                    ? 'Ganador confirmado por el juez'
                    : 'Resultado retirado por el juez',
                },
              },
            }),
          );
        if (
          fightersChanged ||
          after.winner !== row.winnerEntryId ||
          Object.keys(scores).length
        ) {
          ops.push(
            tx.tournamentMatch.update({
              where: { id: row.id },
              data: {
                akaEntryId: after.aka,
                aoEntryId: after.ao,
                winnerEntryId: after.winner,
                ...scores,
                ...(fightersChanged && row.refereeState
                  ? {
                      refereeState: Prisma.DbNull,
                      refereeVersion: { increment: 1 },
                    }
                  : {}),
                ...(!fightersChanged &&
                after.winner !== row.winnerEntryId &&
                row.refereeState
                  ? {
                      refereeState: {
                        ...(row.refereeState as object),
                        remainingMs: remainingTime(
                          row.refereeState as unknown as RefereeState,
                        ),
                        runningSince: null,
                      },
                      refereeVersion: { increment: 1 },
                    }
                  : {}),
                ...(fightersChanged || after.winner !== row.winnerEntryId
                  ? { operationStatus: after.winner ? 'FINISHED' : 'PENDING' }
                  : {}),
              },
            }),
          );
        }
      }

      if (category.format !== TournamentFormat.ROUND_ROBIN) {
        const places = placements(next);
        for (const entry of entries) {
          const place = places.get(entry.id) ?? null;
          if (place !== entry.place) {
            ops.push(
              tx.tournamentEntry.update({
                where: { id: entry.id },
                data: { place },
              }),
            );
          }
        }
      }
      if (ops.length) await Promise.all(ops);
      if (delegate) {
        const payloadHash = createHash('sha256')
          .update(
            JSON.stringify({
              winnerEntryId: delegate.winnerEntryId,
              note: delegate.note.trim(),
              expectedVersion: delegate.expectedVersion,
            }),
          )
          .digest('hex');
        await tx.tournamentDeskEvent.create({
          data: {
            matchId,
            actorId: requesterId,
            requestId: delegate.requestId,
            action: {
              action: 'DELEGATED_RESULT',
              payloadHash,
              note: delegate.note.trim(),
              winnerEntryId: delegate.winnerEntryId,
            },
          },
        });
      }
    });
  }

  async studentResults(dojoId: string, studentId: string, requesterId: string) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);
    return this.results({ userId: studentId, tournament: { dojoId } });
  }

  myResults(userId: string, dojoId?: string) {
    return this.results({
      userId,
      ...(dojoId ? { tournament: { dojoId } } : {}),
    });
  }

  async operateMatch(
    dojoId: string,
    id: string,
    matchId: string,
    actorId: string,
    dto: MatchOperationDto,
  ) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Tournament" WHERE "id" = ${id} AND "dojoId" = ${dojoId} FOR UPDATE`;
      const tournament = await tx.tournament.findFirst({
        where: { id, dojoId },
      });
      if (!tournament) throw new NotFoundException('El torneo no existe');
      if (!tournament.hosted)
        throw new BadRequestException(
          'La operación de tatamis está disponible para torneos organizados por la escuela',
        );
      const matches = await tx.tournamentMatch.findMany({
        where: { category: { tournamentId: id } },
      });
      const match = matches.find((row) => row.id === matchId);
      if (!match)
        throw new NotFoundException('El combate no pertenece a este torneo');
      if (match.winnerEntryId && dto.operationStatus !== undefined)
        throw new BadRequestException(
          'Este combate ya terminó. Corrige el resultado desde su llave si corresponde.',
        );
      const candidate = {
        ...match,
        ...(dto.tatami !== undefined
          ? { tatami: emptyToNull(dto.tatami) }
          : {}),
        ...(dto.scheduledTime !== undefined
          ? { scheduledTime: dto.scheduledTime || null }
          : {}),
        ...(dto.durationMinutes != null
          ? { durationMinutes: dto.durationMinutes }
          : {}),
        operationStatus: match.winnerEntryId
          ? 'FINISHED'
          : (dto.operationStatus ?? match.operationStatus),
      };
      const entries = await tx.tournamentEntry.findMany({
        where: { tournamentId: id },
      });
      assertMatchOperation(candidate, matches, entries);
      await tx.tournamentMatch.update({
        where: { id: matchId },
        data: {
          ...(match.refereeState && candidate.operationStatus !== 'IN_PROGRESS'
            ? {
                refereeState: {
                  ...(match.refereeState as object),
                  remainingMs: remainingTime(
                    match.refereeState as unknown as RefereeState,
                  ),
                  runningSince: null,
                },
                refereeVersion: { increment: 1 },
              }
            : {}),
          tatami: candidate.tatami,
          scheduledTime: candidate.scheduledTime,
          durationMinutes: candidate.durationMinutes,
          operationStatus: candidate.operationStatus,
        },
      });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'TOURNAMENT_MATCH',
          entityId: matchId,
          action: 'MATCH_OPERATION',
          summary:
            `${tournament.title} · Tatami ${candidate.tatami ?? 'sin asignar'} · ${candidate.scheduledTime ?? 'Sin hora'} · ${candidate.operationStatus}`.slice(
              0,
              400,
            ),
        },
      });
    });
    return this.readDetail(dojoId, id);
  }

  async myCalls(userId: string, dojoId?: string) {
    const entries = await this.prisma.tournamentEntry.findMany({
      where: { userId },
      select: { id: true },
    });
    if (!entries.length) return [];
    const ids = entries.map((entry) => entry.id);
    const matches = await this.prisma.tournamentMatch.findMany({
      where: {
        winnerEntryId: null,
        operationStatus: { in: ['CALLED', 'IN_PROGRESS'] },
        OR: [{ akaEntryId: { in: ids } }, { aoEntryId: { in: ids } }],
        category: {
          tournament: {
            ...(dojoId ? { dojoId } : {}),
            date: { gte: new Date(nowInChile().date) },
          },
        },
      },
      include: {
        category: {
          include: {
            tournament: {
              select: {
                title: true,
                date: true,
                dojo: { select: { name: true } },
              },
            },
          },
        },
      },
    });
    return matches.map((match) => ({
      id: match.id,
      category: match.category.name,
      tournament: match.category.tournament.title,
      date: day(match.category.tournament.date),
      dojoName: match.category.tournament.dojo.name,
      tatami: match.tatami,
      status: match.operationStatus,
      scheduledTime: match.scheduledTime,
    }));
  }

  private async results(where: {
    userId: string;
    tournament?: { dojoId: string };
  }) {
    const rows = await this.prisma.tournamentEntry.findMany({
      where,
      include: {
        tournament: {
          select: {
            id: true,
            title: true,
            date: true,
            place: true,
            dojo: { select: { name: true } },
          },
        },
        category: { select: { name: true, discipline: true } },
      },
      orderBy: { tournament: { date: 'desc' } },
    });
    return {
      medals: countMedals(rows),
      results: rows.map((r) => ({
        id: r.id,
        tournamentId: r.tournament.id,
        title: r.tournament.title,
        date: day(r.tournament.date),
        venue: r.tournament.place,
        dojoName: r.tournament.dojo.name,
        category: r.category?.name ?? null,
        discipline: r.category?.discipline ?? null,
        place: r.place,
        resultNote: r.resultNote,
      })),
    };
  }

  private async readDetail(dojoId: string, id: string) {
    const tournament = await this.owned(dojoId, id);
    const [categories, entries] = await Promise.all([
      this.prisma.tournamentCategory.findMany({
        where: { tournamentId: id },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        include: { matches: { orderBy: [{ round: 'asc' }, { slot: 'asc' }] } },
      }),
      this.prisma.tournamentEntry.findMany({
        where: { tournamentId: id },
        orderBy: { name: 'asc' },
      }),
    ]);
    const userIds = entries
      .map((e) => e.userId)
      .filter((v): v is string => Boolean(v));
    const [grades, users] = userIds.length
      ? await Promise.all([
          this.prisma.studentGrade.findMany({
            where: { dojoId, userId: { in: userIds } },
            select: { userId: true, grade: { select: { name: true } } },
          }),
          this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, birthDate: true },
          }),
        ])
      : [[], []];
    const gradeByUser = new Map(grades.map((g) => [g.userId, g.grade.name]));
    const birthByUser = new Map(users.map((u) => [u.id, u.birthDate]));

    return {
      id: tournament.id,
      serverTime: new Date().toISOString(),
      title: tournament.title,
      date: day(tournament.date),
      place: tournament.place,
      hosted: tournament.hosted,
      notes: tournament.notes,
      medals: countMedals(entries.filter((e) => e.userId)),
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        discipline: c.discipline,
        format: c.format,
        gender: c.gender,
        minAge: c.minAge,
        maxAge: c.maxAge,
        minWeight: c.minWeight,
        maxWeight: c.maxWeight,
        minGradeOrder: c.minGradeOrder,
        maxGradeOrder: c.maxGradeOrder,
        matches: c.matches.map((m) => ({
          id: m.id,
          round: m.round,
          slot: m.slot,
          akaEntryId: m.akaEntryId,
          aoEntryId: m.aoEntryId,
          winnerEntryId: m.winnerEntryId,
          akaScore: m.akaScore,
          aoScore: m.aoScore,
          tatami: m.tatami,
          scheduledTime: m.scheduledTime,
          durationMinutes: m.durationMinutes,
          refereeState: m.refereeState,
          refereeVersion: m.refereeVersion,
          operationStatus: m.winnerEntryId ? 'FINISHED' : m.operationStatus,
        })),
      })),
      entries: entries.map((e) => {
        const birth = e.userId ? birthByUser.get(e.userId) : null;
        return {
          id: e.id,
          publicNumber: String(e.screenNumber),
          categoryId: e.categoryId,
          userId: e.userId,
          name: e.name,
          clubName: e.clubName,
          gender: e.gender,
          weightKg: e.weightKg,
          place: e.place,
          resultNote: e.resultNote,
          grade: e.userId ? (gradeByUser.get(e.userId) ?? null) : null,
          age: birth ? ageOn(birth, tournament.date) : null,
        };
      }),
    };
  }

  private categoryData(dto: CategoryDto) {
    return {
      name: dto.name.trim(),
      discipline: dto.discipline,
      format: dto.format ?? TournamentFormat.SINGLE_ELIMINATION,
      gender: dto.gender ?? 'MIXED',
      minAge: dto.minAge ?? null,
      maxAge: dto.maxAge ?? null,
      minWeight: dto.minWeight ?? null,
      maxWeight: dto.maxWeight ?? null,
      minGradeOrder: dto.minGradeOrder ?? null,
      maxGradeOrder: dto.maxGradeOrder ?? null,
    };
  }

  private async owned(dojoId: string, id: string) {
    const tournament = await this.prisma.tournament.findFirst({
      where: { id, dojoId },
    });
    if (!tournament) throw new NotFoundException('Torneo no encontrado');
    return tournament;
  }

  private async category(dojoId: string, id: string, categoryId: string) {
    const category = await this.prisma.tournamentCategory.findFirst({
      where: { id: categoryId, tournamentId: id, tournament: { dojoId } },
    });
    if (!category) throw new NotFoundException('Categoría no encontrada');
    return category;
  }

  private async entry(dojoId: string, id: string, entryId: string) {
    const entry = await this.prisma.tournamentEntry.findFirst({
      where: { id: entryId, tournamentId: id, tournament: { dojoId } },
    });
    if (!entry) throw new NotFoundException('Competidor no encontrado');
    return entry;
  }

  /** An undecided bracket is discarded so it can be drawn again; one with results must be redrawn on purpose. */
  private async releaseFromBracket(entry: {
    id: string;
    categoryId: string | null;
  }) {
    if (!entry.categoryId) return;
    const matches = await this.prisma.tournamentMatch.findMany({
      where: { categoryId: entry.categoryId },
    });
    if (
      !matches.some(
        (m) => m.akaEntryId === entry.id || m.aoEntryId === entry.id,
      )
    )
      return;
    if (matches.some((m) => m.winnerEntryId && !isAutoBye(m))) {
      throw new BadRequestException(
        'La llave de su categoría ya tiene resultados. Sortéala de nuevo antes de moverlo o quitarlo',
      );
    }
    if (
      await this.prisma.tournamentDeskEvent.count({
        where: { match: { categoryId: entry.categoryId } },
      })
    )
      throw new BadRequestException(
        'La categoría tiene historial de arbitraje. No se pueden mover sus participantes.',
      );
    await this.prisma.tournamentMatch.deleteMany({
      where: { categoryId: entry.categoryId },
    });
  }
}
