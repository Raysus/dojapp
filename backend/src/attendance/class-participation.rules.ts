import { BadRequestException } from '@nestjs/common';
import { nowInChile } from '../schedule/schedule.util';

export function classDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    throw new BadRequestException('Fecha de clase inválida');
  return date;
}
/** Convert a Chile civil minute, rejecting nonexistent DST times rather than moving the class. */
export function chileClassInstant(date: string, time: string) {
  classDate(date);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    throw new BadRequestException('Hora de clase inválida');
  const target = Date.parse(`${date}T${time}:00Z`);
  let guess = target;
  for (let i = 0; i < 5; i++) {
    const civil = nowInChile(new Date(guess));
    if (civil.date === date && civil.time === time) return new Date(guess);
    guess += target - Date.parse(`${civil.date}T${civil.time}:00Z`);
  }
  throw new BadRequestException('La hora no existe en el calendario de Chile');
}
export const confirmationDeadline = (date: string, startTime: string) =>
  new Date(chileClassInstant(date, startTime).getTime() - 30 * 60_000);
