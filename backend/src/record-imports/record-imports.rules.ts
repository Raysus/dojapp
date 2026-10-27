import { BadRequestException } from '@nestjs/common';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { normalizeRut } from '../common/rut';
import { nowInChile } from '../schedule/schedule.util';
import type { BankRowDto, HistoricalRowDto } from './record-imports.dto';

export const fingerprint = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const normalizedHistory = (row: HistoricalRowDto) => ({
  line: row.line,
  rut: row.rut?.trim() ?? '',
  email: row.email?.trim().toLowerCase() ?? '',
  studentId: row.studentId ?? '',
  date: row.date,
  slotId: row.slotId ?? '',
  present: row.present ?? null,
  late: row.late ?? false,
  amountCents: row.amountCents ?? null,
  title: row.title?.trim() ?? '',
  reference: row.reference?.trim() ?? '',
  category: row.category ?? 'otro_ingreso',
  period: row.period ?? '',
});
export const normalizedBank = (row: BankRowDto) => ({
  line: row.line,
  date: row.date,
  reference: row.reference.trim(),
  amountCents: row.amountCents,
  description: row.description?.trim() ?? '',
});
export function historicalDate(value: string, now = new Date()) {
  const date = new Date(value);
  if (
    !/^20\d{2}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value ||
    value > nowInChile(now).date
  )
    return null;
  return date;
}
export function identityProblems(row: HistoricalRowDto) {
  const problems: string[] = [];
  if (!row.studentId && !row.email?.trim() && !row.rut?.trim())
    problems.push('Indica RUT, correo o identificador del alumno.');
  if (row.rut?.trim() && !normalizeRut(row.rut))
    problems.push('El RUT no es válido.');
  if (row.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email.trim()))
    problems.push('El correo no es válido.');
  return problems;
}
export function signPreview(
  secret: string,
  actorId: string,
  dojoId: string,
  kind: string,
  digest: string,
  now = Date.now(),
) {
  const expires = Math.floor(now / 1000) + 15 * 60;
  const body = `${expires}.${digest}`;
  const signature = createHmac('sha256', secret)
    .update(JSON.stringify([actorId, dojoId, kind, body]))
    .digest('hex');
  return `${body}.${signature}`;
}
export function verifyPreview(
  secret: string,
  actorId: string,
  dojoId: string,
  kind: string,
  digest: string,
  token: string,
  now = Date.now(),
) {
  const match = /^(\d{10})\.([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(token);
  if (
    !match ||
    Number(match[1]) < Math.floor(now / 1000) ||
    Number(match[1]) > Math.floor(now / 1000) + 15 * 60 ||
    match[2] !== digest
  )
    throw new BadRequestException(
      'La vista previa venció o cambió. Revisa nuevamente el archivo antes de confirmar.',
    );
  const expected = createHmac('sha256', secret)
    .update(JSON.stringify([actorId, dojoId, kind, `${match[1]}.${digest}`]))
    .digest();
  if (!timingSafeEqual(expected, Buffer.from(match[3], 'hex')))
    throw new BadRequestException(
      'La vista previa no corresponde a esta cuenta o escuela.',
    );
}
