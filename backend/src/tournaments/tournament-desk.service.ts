import { ForbiddenException } from '@nestjs/common';
import { assertJudgeAccess } from '../school-functions/function-access';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes, createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { assertParticipation } from '../authorization/student-access';
import { DeskActionDto } from './tournament-desk.dto';
export type RefereeState = {
  durationSeconds: number;
  remainingMs: number;
  runningSince: string | null;
  aka: number;
  ao: number;
  akaPenalties: number;
  aoPenalties: number;
  penaltyLabel: string;
  penaltyLimit: number;
};
export const initialDesk = (): RefereeState => ({
  durationSeconds: 120,
  remainingMs: 120000,
  runningSince: null,
  aka: 0,
  ao: 0,
  akaPenalties: 0,
  aoPenalties: 0,
  penaltyLabel: 'Advertencia',
  penaltyLimit: 4,
});
export function remainingTime(state: RefereeState, now = Date.now()) {
  return Math.max(
    0,
    state.remainingMs -
      (state.runningSince
        ? Math.max(0, now - Date.parse(state.runningSince))
        : 0),
  );
}
const canonical = (v: unknown) =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries(v as object)
        .filter(([, value]) => value !== undefined)
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
@Injectable()
export class TournamentDeskService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}
  private async delegated(
    dojoId: string,
    tournamentId: string,
    matchId: string,
    actorId: string,
  ) {
    try {
      await this.authz.assertInstructorInDojo(actorId, dojoId);
      return false;
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
      const match = await this.prisma.tournamentMatch.findFirst({
        where: {
          id: matchId,
          category: { tournamentId, tournament: { dojoId, hosted: true } },
        },
        select: { tatami: true },
      });
      if (!match)
        throw new ForbiddenException('No tienes acceso a este combate.');
      await assertJudgeAccess(
        this.prisma,
        dojoId,
        actorId,
        tournamentId,
        match.tatami,
      );
      return true;
    }
  }
  async action(
    dojoId: string,
    tournamentId: string,
    matchId: string,
    actorId: string,
    dto: DeskActionDto,
  ) {
    const delegated = await this.delegated(
      dojoId,
      tournamentId,
      matchId,
      actorId,
    );
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Tournament" WHERE "id" = ${tournamentId} AND "dojoId" = ${dojoId} FOR UPDATE`;
      const tournament = await tx.tournament.findFirst({
        where: { id: tournamentId, dojoId, hosted: true },
      });
      if (!tournament)
        throw new NotFoundException(
          'No hay un torneo organizado por esta escuela',
        );
      const received = await tx.tournamentDeskEvent.findUnique({
        where: { requestId: dto.requestId },
      });
      if (received) {
        if (
          received.actorId !== actorId ||
          received.matchId !== matchId ||
          canonical(received.action) !== canonical(dto)
        )
          throw new ConflictException('El envío pertenece a otra operación');
        return { received: true };
      }
      const match = await tx.tournamentMatch.findFirst({
        where: { id: matchId, category: { tournamentId } },
        include: { category: { select: { discipline: true } } },
      });
      if (!match) throw new NotFoundException('Combate no encontrado');
      if (delegated) {
        await tx.$queryRaw`SELECT "id" FROM "SchoolFunctionGrant" WHERE "dojoId"=${dojoId} AND "userId"=${actorId} FOR SHARE`;
        await assertJudgeAccess(
          tx,
          dojoId,
          actorId,
          tournamentId,
          match.tatami,
        );
      }

      if (match.category.discipline !== 'KUMITE')
        throw new BadRequestException(
          'El marcador de puntos y advertencias está disponible para kumite. Registra los resultados de kata desde su llave.',
        );
      if (match.refereeVersion !== dto.expectedVersion)
        throw new ConflictException(
          'La mesa cambió en otro dispositivo. Actualiza antes de continuar.',
        );
      if (match.winnerEntryId)
        throw new BadRequestException(
          'El combate ya tiene ganador. Revisa primero su resultado.',
        );
      const state = {
        ...initialDesk(),
        aka: Number(match.akaScore) || 0,
        ao: Number(match.aoScore) || 0,
        ...(match.refereeState as Partial<RefereeState> | null),
      };
      const now = Date.now();
      if (
        !['CONFIG', 'RESET'].includes(dto.action) &&
        (match.operationStatus !== 'IN_PROGRESS' ||
          !match.tatami ||
          !match.akaEntryId ||
          !match.aoEntryId)
      )
        throw new BadRequestException(
          'Inicia el combate desde la mesa antes de usar el marcador',
        );
      if (dto.action === 'START') {
        if (state.runningSince)
          throw new BadRequestException('El cronómetro ya está en marcha');
        if (state.remainingMs <= 0)
          throw new BadRequestException(
            'El tiempo terminó. Ajusta el tiempo si corresponde.',
          );
        const entrants = await tx.tournamentEntry.findMany({
          where: { id: { in: [match.akaEntryId!, match.aoEntryId!] } },
          select: { userId: true },
        });
        await assertParticipation(
          tx,
          dojoId,
          entrants.flatMap((e) => (e.userId ? [e.userId] : [])),
        );
        state.runningSince = new Date(now).toISOString();
      } else if (dto.action === 'PAUSE') {
        state.remainingMs = remainingTime(state, now);
        state.runningSince = null;
      } else if (dto.action === 'CONFIG') {
        if (state.runningSince)
          throw new BadRequestException(
            'Pausa el cronómetro antes de cambiar la configuración',
          );
        if (dto.durationSeconds != null) {
          if (match.refereeState && !dto.note?.trim())
            throw new BadRequestException(
              'Indica el motivo del cambio de duración',
            );
          state.durationSeconds = dto.durationSeconds;
          state.remainingMs = dto.durationSeconds * 1000;
        }
        if (dto.penaltyLimit != null) state.penaltyLimit = dto.penaltyLimit;
        if (dto.penaltyLabel?.trim())
          state.penaltyLabel = dto.penaltyLabel.trim();
      } else if (dto.action === 'RESET') {
        if (state.runningSince || !dto.note?.trim())
          throw new BadRequestException(
            'Pausa e indica el motivo antes de reiniciar',
          );
        Object.assign(state, {
          remainingMs: state.durationSeconds * 1000,
          aka: 0,
          ao: 0,
          akaPenalties: 0,
          aoPenalties: 0,
        });
      } else if (dto.action === 'TIME') {
        if (
          state.runningSince ||
          !dto.note?.trim() ||
          dto.value == null ||
          dto.value < 0
        )
          throw new BadRequestException(
            'Pausa e indica el tiempo y el motivo de la corrección',
          );
        state.remainingMs = dto.value * 1000;
      } else {
        if (!dto.side || dto.value == null)
          throw new BadRequestException('Indica el lado y valor');
        const key = dto.side === 'AKA' ? 'aka' : 'ao';
        if (dto.action === 'SCORE') {
          if (dto.value < 1 || dto.value > 3)
            throw new BadRequestException('Los puntos deben ser 1, 2 o 3');
          state[key] += dto.value;
        } else if (dto.action === 'CORRECTION') {
          if (!dto.note?.trim() || dto.value < 0 || dto.value > 999)
            throw new BadRequestException(
              'Indica la puntuación corregida y el motivo',
            );
          state[key] = dto.value;
        } else if (dto.action === 'PENALTY') {
          if (![1, -1].includes(dto.value) || !dto.note?.trim())
            throw new BadRequestException(
              'Indica el motivo de la advertencia o penalización',
            );
          const p = dto.side === 'AKA' ? 'akaPenalties' : 'aoPenalties';
          state[p] = Math.max(0, state[p] + dto.value);
        }
        if (
          state.aka > 999 ||
          state.ao > 999 ||
          state.akaPenalties > 99 ||
          state.aoPenalties > 99
        )
          throw new BadRequestException('Valor fuera del límite');
      }
      await tx.tournamentMatch.update({
        where: { id: matchId },
        data: {
          refereeState: state,
          refereeVersion: { increment: 1 },
          akaScore: String(state.aka),
          aoScore: String(state.ao),
        },
      });
      await tx.tournamentDeskEvent.create({
        data: {
          matchId,
          actorId,
          requestId: dto.requestId,
          action: dto as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'TOURNAMENT_MATCH',
          entityId: matchId,
          action: 'tournament.desk',
          summary:
            `${dto.action}${dto.side ? ` ${dto.side}` : ''} · ${dto.note ?? ''}`.slice(
              0,
              400,
            ),
        },
      });
      return { received: true };
    });
  }
  async history(
    dojoId: string,
    tournamentId: string,
    matchId: string,
    actorId: string,
  ) {
    await this.delegated(dojoId, tournamentId, matchId, actorId);
    const match = await this.prisma.tournamentMatch.findFirst({
      where: {
        id: matchId,
        category: { tournamentId, tournament: { dojoId } },
      },
    });
    if (!match) throw new NotFoundException('Combate no encontrado');
    return this.prisma.tournamentDeskEvent.findMany({
      where: { matchId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, actorId: true, action: true, createdAt: true },
    });
  }
  async screenLink(
    dojoId: string,
    id: string,
    actorId: string,
    enabled: boolean,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const token = enabled ? randomBytes(32).toString('hex') : null;
    const expiresAt = enabled
      ? new Date(Date.now() + 24 * 60 * 60 * 1000)
      : null;
    const changed = await this.prisma.tournament.updateMany({
      where: { id, dojoId, hosted: true },
      data: {
        screenHash: token ? hash(token) : null,
        screenExpiresAt: expiresAt,
      },
    });
    if (!changed.count) throw new NotFoundException('Torneo no encontrado');
    await this.prisma.auditEvent.create({
      data: {
        dojoId,
        actorId,
        entity: 'Tournament',
        entityId: id,
        action: 'tournament.screen',
        summary: enabled
          ? 'Creó enlace de pantalla por 24 horas, sin nombres de participantes'
          : 'Deshabilitó el enlace de pantalla',
      },
    });
    return {
      url: token
        ? `${(process.env.APP_PUBLIC_URL || 'https://dojirapp.cl').replace(/\/+$/, '')}/torneo/pantalla/${token}`
        : null,
      expiresAt,
    };
  }
  async publicScreen(token: string) {
    if (!/^[a-f0-9]{64}$/.test(token))
      throw new NotFoundException('Pantalla no disponible');
    const tournament = await this.prisma.tournament.findUnique({
      where: { screenHash: hash(token) },
      select: { id: true, title: true, date: true, screenExpiresAt: true },
    });
    if (
      !tournament?.screenExpiresAt ||
      tournament.screenExpiresAt.getTime() <= Date.now()
    )
      throw new NotFoundException('El enlace expiró o fue deshabilitado');
    const [categories, entries] = await Promise.all([
      this.prisma.tournamentCategory.findMany({
        where: { tournamentId: tournament.id },
        select: {
          name: true,
          matches: { orderBy: [{ round: 'asc' }, { slot: 'asc' }] },
        },
      }),
      this.prisma.tournamentEntry.findMany({
        where: { tournamentId: tournament.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, screenNumber: true },
      }),
    ]);
    const labels = new Map(
      entries.map((e) => [e.id, `Participante ${e.screenNumber}`]),
    );
    return {
      title: tournament.title,
      date: tournament.date,
      serverTime: new Date().toISOString(),
      expiresAt: tournament.screenExpiresAt,
      matches: categories
        .flatMap((c) =>
          c.matches
            .filter(
              (m) =>
                !m.winnerEntryId && m.tatami && m.akaEntryId && m.aoEntryId,
            )
            .map((m) => ({
              id: hash(m.id).slice(0, 16),
              code: `${c.name} · ${m.round}-${m.slot + 1}`,
              category: c.name,
              tatami: m.tatami,
              scheduledTime: m.scheduledTime,
              status: m.operationStatus,
              aka: labels.get(m.akaEntryId!) ?? 'Por definir',
              ao: labels.get(m.aoEntryId!) ?? 'Por definir',
              akaScore: m.akaScore ?? '0',
              aoScore: m.aoScore ?? '0',
              clock: m.refereeState
                ? {
                    remainingMs: remainingTime(
                      m.refereeState as unknown as RefereeState,
                    ),
                    running: !!(m.refereeState as unknown as RefereeState)
                      .runningSince,
                  }
                : null,
            })),
        )
        .sort((a, b) =>
          (a.scheduledTime ?? '99:99').localeCompare(
            b.scheduledTime ?? '99:99',
          ),
        ),
    };
  }
}
