import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
export const preferenceKinds = [
  'FAVORITES',
  'NOTES',
  'IMPORT_ATTENDANCE',
  'IMPORT_PAYMENT',
  'IMPORT_BANK',
] as const;
export function cleanPreference(
  kind: string,
  input: unknown,
): Prisma.InputJsonValue {
  if (
    !preferenceKinds.includes(kind as (typeof preferenceKinds)[number]) ||
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input)
  )
    throw new BadRequestException('Preferencia inválida.');
  if (Buffer.byteLength(JSON.stringify(input)) > 40000)
    throw new BadRequestException(
      'La configuración supera el tamaño permitido.',
    );
  const value = input as Record<string, unknown>;
  const text = (v: unknown, max: number) => {
    if (typeof v !== 'string' || !v.trim() || v.trim().length > max)
      throw new BadRequestException('Revisa los textos de la configuración.');
    return v.trim();
  };
  if (kind === 'FAVORITES') {
    if (
      !Array.isArray(value.keys) ||
      value.keys.length > 6 ||
      value.keys.some(
        (k) => typeof k !== 'string' || !/^[-a-z0-9]{1,50}$/.test(k),
      )
    )
      throw new BadRequestException('Selecciona hasta seis accesos favoritos.');
    return { keys: [...new Set(value.keys as string[])] };
  }
  if (kind === 'NOTES') {
    if (!Array.isArray(value.templates) || value.templates.length > 30)
      throw new BadRequestException('Puedes guardar hasta treinta plantillas.');
    const templates = value.templates.map((raw) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        throw new BadRequestException('Plantilla inválida.');
      const row = raw as Record<string, unknown>;
      if (!['OBSERVATION', 'JUSTIFICATION'].includes(String(row.kind)))
        throw new BadRequestException('Tipo de plantilla inválido.');
      return {
        id: text(row.id, 80),
        title: text(row.title, 60),
        text: text(row.text, 500),
        kind: String(row.kind),
      };
    });
    if (new Set(templates.map((t) => t.id)).size !== templates.length)
      throw new BadRequestException('Hay plantillas repetidas.');
    return { templates };
  }
  if (!Array.isArray(value.formats) || value.formats.length > 10)
    throw new BadRequestException(
      'Puedes guardar hasta diez formatos por tipo de importación.',
    );
  const keys = new Set([
    'date',
    'rut',
    'email',
    'studentId',
    'slotId',
    'present',
    'late',
    'amount',
    'reference',
    'title',
    'category',
    'period',
    'debit',
    'type',
  ]);
  return {
    formats: value.formats.map((raw) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        throw new BadRequestException('Formato inválido.');
      const row = raw as Record<string, unknown>;
      if (
        !row.columns ||
        typeof row.columns !== 'object' ||
        Array.isArray(row.columns)
      )
        throw new BadRequestException('Columnas inválidas.');
      const cols: Record<string, string> = {};
      for (const [key, val] of Object.entries(row.columns)) {
        if (!keys.has(key))
          throw new BadRequestException('Columna no reconocida.');
        cols[key] = text(val, 160);
      }
      return { id: text(row.id, 80), name: text(row.name, 60), columns: cols };
    }),
  };
}
