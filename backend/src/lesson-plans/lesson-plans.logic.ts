export const BLOCK_KINDS = [
  'WARMUP',
  'KIHON',
  'KATA',
  'KUMITE',
  'GAMES',
  'CONDITIONING',
  'CLOSING',
  'OTHER',
] as const;

export type BlockKind = (typeof BLOCK_KINDS)[number];

export type LessonBlock = { kind: BlockKind; minutes: number; notes: string };

export const MAX_BLOCKS = 20;
export const MAX_BLOCK_MINUTES = 180;

/** Reads blocks stored as JSON, dropping anything malformed instead of failing the whole plan. */
export function readBlocks(value: unknown): LessonBlock[] {
  if (!Array.isArray(value)) return [];
  const out: LessonBlock[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const kind = BLOCK_KINDS.includes(row.kind as BlockKind)
      ? (row.kind as BlockKind)
      : null;
    const minutes =
      typeof row.minutes === 'number' ? Math.round(row.minutes) : NaN;
    if (!kind || !Number.isFinite(minutes) || minutes < 1) continue;
    out.push({
      kind,
      minutes: Math.min(minutes, MAX_BLOCK_MINUTES),
      notes: typeof row.notes === 'string' ? row.notes.trim() : '',
    });
    if (out.length === MAX_BLOCKS) break;
  }
  return out;
}

export function cleanBlocks(
  blocks: { kind: BlockKind; minutes: number; notes?: string | null }[],
): LessonBlock[] {
  return blocks.map((b) => ({
    kind: b.kind,
    minutes: Math.round(b.minutes),
    notes: (b.notes ?? '').trim(),
  }));
}

export function totalMinutes(blocks: LessonBlock[]) {
  return blocks.reduce((sum, b) => sum + b.minutes, 0);
}

/** "18:30" → minutes since midnight; null when malformed. */
function clock(value: string | null | undefined) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value ?? '');
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function slotMinutes(start: string, end: string | null | undefined) {
  const a = clock(start);
  const b = clock(end);
  if (a == null || b == null || b <= a) return null;
  return b - a;
}
