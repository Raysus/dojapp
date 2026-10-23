export type CategoryRule = {
  gender: string;
  minAge: number | null;
  maxAge: number | null;
  minWeight: number | null;
  maxWeight: number | null;
  minGradeOrder: number | null;
  maxGradeOrder: number | null;
};

export type Competitor = {
  age: number | null;
  weightKg: number | null;
  gradeOrder: number | null;
  gender: string | null;
};

function within(value: number | null, min: number | null, max: number | null) {
  if (min == null && max == null) return true;
  if (value == null) return false;
  return (min == null || value >= min) && (max == null || value <= max);
}

/** A bound the school set but we cannot check (no birth date, not weighed yet) does not fit. */
export function categoryFits(category: CategoryRule, competitor: Competitor) {
  if (category.gender !== 'MIXED' && competitor.gender !== category.gender)
    return false;
  return (
    within(competitor.age, category.minAge, category.maxAge) &&
    within(competitor.weightKg, category.minWeight, category.maxWeight) &&
    within(
      competitor.gradeOrder,
      category.minGradeOrder,
      category.maxGradeOrder,
    )
  );
}

export function suggestCategory<T extends CategoryRule & { id: string }>(
  categories: T[],
  competitor: Competitor,
) {
  const matches = categories.filter((c) => categoryFits(c, competitor));
  // A first-match policy silently depends on display order. A coach must resolve
  // overlapping rules instead of sending a competitor to an arbitrary division.
  return matches.length === 1 ? matches[0].id : null;
}

export type BracketMatch = {
  round: number;
  slot: number;
  aka: string | null;
  ao: string | null;
  winner: string | null;
};

export function bracketSize(count: number) {
  let size = 2;
  while (size < count) size *= 2;
  return size;
}

/**
 * Single elimination. The order of `entryIds` is the draw; byes go to the first
 * competitors so nobody gets two byes and every first-round match has aka.
 */
export function buildBracket(entryIds: string[]): BracketMatch[] {
  if (entryIds.length < 2) return [];
  const size = bracketSize(entryIds.length);
  const half = size / 2;
  const byes = size - entryIds.length;
  const matches: BracketMatch[] = [];

  const fighting = entryIds.slice(byes);
  for (let slot = 0; slot < half; slot++) {
    if (slot < byes) {
      matches.push({
        round: 1,
        slot,
        aka: entryIds[slot],
        ao: null,
        winner: null,
      });
    } else {
      const i = (slot - byes) * 2;
      matches.push({
        round: 1,
        slot,
        aka: fighting[i],
        ao: fighting[i + 1],
        winner: null,
      });
    }
  }
  for (let round = 2, count = half / 2; count >= 1; round++, count /= 2) {
    for (let slot = 0; slot < count; slot++) {
      matches.push({ round, slot, aka: null, ao: null, winner: null });
    }
  }
  return propagate(matches);
}

/** Round-robin schedule using the circle method; odd fields rotate a rest round. */
export function buildRoundRobin(entryIds: string[]): BracketMatch[] {
  if (entryIds.length < 2) return [];
  const rotation: Array<string | null> = [...entryIds];
  if (rotation.length % 2) rotation.push(null);
  const half = rotation.length / 2;
  const matches: BracketMatch[] = [];
  for (let round = 1; round < rotation.length; round++) {
    let slot = 0;
    for (let i = 0; i < half; i++) {
      const aka = rotation[i];
      const ao = rotation[rotation.length - 1 - i];
      if (aka && ao)
        matches.push({ round, slot: slot++, aka, ao, winner: null });
    }
    rotation.splice(1, 0, rotation.pop()!);
  }
  return matches;
}

export function setRoundRobinWinner(
  input: BracketMatch[],
  round: number,
  slot: number,
  winner: string | null,
) {
  const match = input.find((row) => row.round === round && row.slot === slot);
  if (!match) throw new Error('match-not-found');
  if (winner && winner !== match.aka && winner !== match.ao)
    throw new Error('not-in-match');
  return input.map((row) =>
    row.round === round && row.slot === slot ? { ...row, winner } : { ...row },
  );
}

export function roundsOf(matches: BracketMatch[]) {
  return matches.reduce((max, m) => Math.max(max, m.round), 0);
}

/** Moves winners forward, fills byes and clears results that no longer make sense. */
export function propagate(input: BracketMatch[]): BracketMatch[] {
  const matches = input.map((m) => ({ ...m }));
  const at = new Map(matches.map((m) => [`${m.round}:${m.slot}`, m]));
  const rounds = roundsOf(matches);

  for (let round = 1; round <= rounds; round++) {
    for (const match of matches.filter((m) => m.round === round)) {
      if (round > 1) {
        match.aka = at.get(`${round - 1}:${match.slot * 2}`)?.winner ?? null;
        match.ao = at.get(`${round - 1}:${match.slot * 2 + 1}`)?.winner ?? null;
      }
      if (round === 1 && match.aka && !match.ao) {
        match.winner = match.aka;
      } else if (
        match.winner &&
        match.winner !== match.aka &&
        match.winner !== match.ao
      ) {
        match.winner = null;
      } else if (!match.aka || !match.ao) {
        match.winner = null;
      }
    }
  }
  return matches;
}

export function isBye(match: BracketMatch) {
  return match.round === 1 && Boolean(match.aka) && !match.ao;
}

export function setWinner(
  matches: BracketMatch[],
  round: number,
  slot: number,
  winner: string | null,
) {
  const target = matches.find((m) => m.round === round && m.slot === slot);
  if (!target) throw new Error('match-not-found');
  if (isBye(target)) throw new Error('bye');
  if (winner !== null && winner !== target.aka && winner !== target.ao)
    throw new Error('not-in-match');
  return propagate(matches.map((m) => (m === target ? { ...m, winner } : m)));
}

/** Gold and silver from the final, bronze for both semifinal losers. */
export function placements(matches: BracketMatch[]) {
  const places = new Map<string, 1 | 2 | 3>();
  const rounds = roundsOf(matches);
  if (!rounds) return places;
  const loser = (m: BracketMatch) =>
    m.winner ? (m.winner === m.aka ? m.ao : m.aka) : null;

  const final = matches.find((m) => m.round === rounds);
  if (final?.winner) {
    places.set(final.winner, 1);
    const second = loser(final);
    if (second) places.set(second, 2);
  }
  if (rounds >= 2) {
    for (const semi of matches.filter((m) => m.round === rounds - 1)) {
      const third = loser(semi);
      if (third) places.set(third, 3);
    }
  }
  return places;
}

export function shuffled<T>(items: T[], random = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
