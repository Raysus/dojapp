import type { BlockKind, ClassPlan, LessonBlock } from '../services/lessonPlans.service'

export const BLOCK_KINDS: BlockKind[] = [
  'WARMUP',
  'KIHON',
  'KATA',
  'KUMITE',
  'GAMES',
  'CONDITIONING',
  'CLOSING',
  'OTHER',
]

export const BLOCK_LABEL: Record<BlockKind, string> = {
  WARMUP: 'Calentamiento',
  KIHON: 'Kihon',
  KATA: 'Kata',
  KUMITE: 'Kumite',
  GAMES: 'Juegos',
  CONDITIONING: 'Acondicionamiento',
  CLOSING: 'Cierre',
  OTHER: 'Otro',
}

export function starterBlocks(): LessonBlock[] {
  return [
    { kind: 'WARMUP', minutes: 10, notes: '' },
    { kind: 'KIHON', minutes: 20, notes: '' },
    { kind: 'KATA', minutes: 20, notes: '' },
    { kind: 'KUMITE', minutes: 15, notes: '' },
    { kind: 'CLOSING', minutes: 5, notes: 'Mokuso, dojo kun y saludo' },
  ]
}

export function sumMinutes(blocks: Pick<LessonBlock, 'minutes'>[]) {
  return blocks.reduce((sum, b) => sum + (Number.isFinite(b.minutes) ? b.minutes : 0), 0)
}

/** Compares the plan with the class length from the schedule. */
export function fitText(total: number, classMinutes: number | null) {
  if (!classMinutes) return `${total} min`
  if (total === classMinutes) return `${total} min · calza justo con la clase`
  if (total < classMinutes) return `${total} de ${classMinutes} min · sobran ${classMinutes - total}`
  return `${total} de ${classMinutes} min · te pasas por ${total - classMinutes}`
}

/** Minute ranges for each block: 0–10, 10–30… */
export function timeline(blocks: LessonBlock[]) {
  let start = 0
  return blocks.map(block => {
    const row = { ...block, from: start, to: start + block.minutes }
    start = row.to
    return row
  })
}

export function moveBlock<T>(items: T[], index: number, delta: -1 | 1) {
  const target = index + delta
  if (target < 0 || target >= items.length) return items
  const next = [...items]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

const cacheKey = (dojoId: string, date: string, slotId: string) =>
  `dojirapp.classPlan.${dojoId}.${date}.${slotId || '-'}`

/** Keeps the day's plan readable on the tatami without signal. */
export function cacheClassPlan(dojoId: string, value: ClassPlan) {
  try {
    localStorage.setItem(cacheKey(dojoId, value.date, value.slotId), JSON.stringify(value))
  } catch {
    // Storage full or blocked: the plan simply is not available offline.
  }
}

export function cachedClassPlan(dojoId: string, date: string, slotId: string): ClassPlan | null {
  try {
    const raw = localStorage.getItem(cacheKey(dojoId, date, slotId))
    return raw ? (JSON.parse(raw) as ClassPlan) : null
  } catch {
    return null
  }
}
