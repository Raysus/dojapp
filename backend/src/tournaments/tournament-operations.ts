import { BadRequestException, ConflictException } from '@nestjs/common';

type Entry = {
  id: string;
  userId: string | null;
  name: string;
  clubName: string | null;
};
type Bout = {
  id: string;
  akaEntryId: string | null;
  aoEntryId: string | null;
  winnerEntryId: string | null;
  tatami: string | null;
  scheduledTime: string | null;
  durationMinutes: number;
  operationStatus: string;
};
const active = (status: string) =>
  status === 'CALLED' || status === 'IN_PROGRESS';
const normalize = (value: string | null) =>
  (value ?? '').trim().toLocaleLowerCase('es');
const minute = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export function assertMatchOperation(
  candidate: Bout,
  matches: Bout[],
  entries: Entry[],
) {
  if (candidate.scheduledTime && !candidate.tatami)
    throw new BadRequestException('Asigna un tatami para programar la hora');
  if (
    candidate.scheduledTime &&
    minute(candidate.scheduledTime) + candidate.durationMinutes > 1440
  )
    throw new BadRequestException(
      'El bloque debe terminar dentro del día del torneo',
    );
  if (
    active(candidate.operationStatus) &&
    (!candidate.tatami ||
      !candidate.akaEntryId ||
      !candidate.aoEntryId ||
      candidate.winnerEntryId)
  ) {
    throw new BadRequestException(
      'Solo se puede llamar o iniciar un combate pendiente con dos competidores y tatami asignado',
    );
  }
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const identity = (id: string | null) => {
    const entry = id ? byId.get(id) : undefined;
    return entry
      ? entry.userId
        ? `user:${entry.userId}`
        : `guest:${normalize(entry.name)}:${normalize(entry.clubName)}`
      : null;
  };
  const participants = new Set(
    [identity(candidate.akaEntryId), identity(candidate.aoEntryId)].filter(
      Boolean,
    ),
  );
  for (const other of matches) {
    if (other.id === candidate.id) continue;
    const shared = [identity(other.akaEntryId), identity(other.aoEntryId)].some(
      (key) => key && participants.has(key),
    );
    const sameTatami = Boolean(
      candidate.tatami &&
      normalize(candidate.tatami) === normalize(other.tatami),
    );
    if (
      active(candidate.operationStatus) &&
      active(other.operationStatus) &&
      !other.winnerEntryId &&
      (shared ||
        (sameTatami && candidate.operationStatus === other.operationStatus))
    ) {
      throw new ConflictException(
        shared
          ? 'Un competidor ya está llamado o compitiendo en otro combate'
          : 'Ese tatami ya tiene un combate en ese estado',
      );
    }
    if (!candidate.scheduledTime || !other.scheduledTime) continue;
    const overlap =
      minute(candidate.scheduledTime) <
        minute(other.scheduledTime) + other.durationMinutes &&
      minute(other.scheduledTime) <
        minute(candidate.scheduledTime) + candidate.durationMinutes;
    if (overlap && (sameTatami || shared))
      throw new ConflictException(
        shared
          ? 'El horario se cruza con otra categoría del mismo competidor'
          : 'Hay otro combate programado en ese tatami durante ese bloque',
      );
  }
}
