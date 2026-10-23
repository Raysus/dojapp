import {
  buildBracket,
  buildRoundRobin,
  categoryFits,
  placements,
  setWinner,
  setRoundRobinWinner,
  shuffled,
  suggestCategory,
  type CategoryRule,
} from './tournaments.logic';

const open: CategoryRule = {
  gender: 'MIXED',
  minAge: null,
  maxAge: null,
  minWeight: null,
  maxWeight: null,
  minGradeOrder: null,
  maxGradeOrder: null,
};

describe('tournament categories', () => {
  const kumiteKids = {
    ...open,
    id: 'k',
    minAge: 10,
    maxAge: 11,
    maxWeight: 40,
  };
  const kumiteGirls = { ...open, id: 'g', gender: 'F', minAge: 10, maxAge: 11 };
  const kataNovice = { ...open, id: 'n', maxGradeOrder: 3 };

  it('fits by age, weight, grade and gender', () => {
    expect(
      categoryFits(kumiteKids, {
        age: 10,
        weightKg: 38,
        gradeOrder: 2,
        gender: null,
      }),
    ).toBe(true);
    expect(
      categoryFits(kumiteKids, {
        age: 12,
        weightKg: 38,
        gradeOrder: 2,
        gender: null,
      }),
    ).toBe(false);
    expect(
      categoryFits(kumiteKids, {
        age: 10,
        weightKg: 45,
        gradeOrder: 2,
        gender: null,
      }),
    ).toBe(false);
    expect(
      categoryFits(kumiteGirls, {
        age: 10,
        weightKg: null,
        gradeOrder: 2,
        gender: 'M',
      }),
    ).toBe(false);
    expect(
      categoryFits(kataNovice, {
        age: null,
        weightKg: null,
        gradeOrder: 3,
        gender: null,
      }),
    ).toBe(true);
  });

  it('does not guess when the data to check is missing', () => {
    expect(
      categoryFits(kumiteKids, {
        age: 10,
        weightKg: null,
        gradeOrder: 2,
        gender: null,
      }),
    ).toBe(false);
  });

  it('suggests only when exactly one category fits', () => {
    const competitor = { age: 10, weightKg: 35, gradeOrder: 2, gender: 'F' };
    expect(suggestCategory([kumiteGirls, kumiteKids], competitor)).toBeNull();
    expect(suggestCategory([kumiteGirls], competitor)).toBe('g');
    expect(
      suggestCategory([kumiteKids], { ...competitor, age: 30 }),
    ).toBeNull();
  });
});

describe('brackets', () => {
  it('schedules every round-robin pairing once and does not auto-advance winners', () => {
    const matches = buildRoundRobin(['a', 'b', 'c', 'd', 'e']);
    expect(matches).toHaveLength(10);
    expect(
      new Set(matches.map((m) => [m.aka, m.ao].sort().join(':'))).size,
    ).toBe(10);
    expect(matches.every((m) => !m.winner)).toBe(true);
    const updated = setRoundRobinWinner(matches, 1, 0, matches[0].aka);
    expect(updated.filter((m) => m.winner)).toHaveLength(1);
    expect(updated).toHaveLength(matches.length);
  });

  it('gives byes so every first-round match has aka and nobody waits twice', () => {
    const matches = buildBracket(['a', 'b', 'c', 'd', 'e']);
    const first = matches.filter((m) => m.round === 1);
    expect(first).toEqual([
      { round: 1, slot: 0, aka: 'a', ao: null, winner: 'a' },
      { round: 1, slot: 1, aka: 'b', ao: null, winner: 'b' },
      { round: 1, slot: 2, aka: 'c', ao: null, winner: 'c' },
      { round: 1, slot: 3, aka: 'd', ao: 'e', winner: null },
    ]);
    expect(matches.find((m) => m.round === 2 && m.slot === 0)).toMatchObject({
      aka: 'a',
      ao: 'b',
    });
    expect(matches.filter((m) => m.round === 3)).toHaveLength(1);
  });

  it('needs two competitors', () => {
    expect(buildBracket(['solo'])).toEqual([]);
    expect(buildBracket(['a', 'b'])).toEqual([
      { round: 1, slot: 0, aka: 'a', ao: 'b', winner: null },
    ]);
  });

  it('moves winners forward and hands out medals', () => {
    let m = buildBracket(['a', 'b', 'c', 'd']);
    m = setWinner(m, 1, 0, 'a');
    m = setWinner(m, 1, 1, 'd');
    expect(m.find((x) => x.round === 2)).toMatchObject({
      aka: 'a',
      ao: 'd',
      winner: null,
    });
    m = setWinner(m, 2, 0, 'd');
    expect(Object.fromEntries(placements(m))).toEqual({
      d: 1,
      a: 2,
      b: 3,
      c: 3,
    });
  });

  it('clears later rounds when an earlier result is corrected', () => {
    let m = buildBracket(['a', 'b', 'c', 'd']);
    m = setWinner(m, 1, 0, 'a');
    m = setWinner(m, 1, 1, 'd');
    m = setWinner(m, 2, 0, 'a');
    m = setWinner(m, 1, 0, 'b');
    expect(m.find((x) => x.round === 2)).toMatchObject({
      aka: 'b',
      ao: 'd',
      winner: null,
    });
    expect(placements(m).get('a')).toBe(3);
  });

  it('does not give bronze for a bye', () => {
    let m = buildBracket(['a', 'b', 'c']);
    m = setWinner(m, 1, 1, 'b');
    m = setWinner(m, 2, 0, 'a');
    expect(Object.fromEntries(placements(m))).toEqual({ a: 1, b: 2, c: 3 });
  });

  it('rejects a winner who is not in the match', () => {
    const m = buildBracket(['a', 'b', 'c', 'd']);
    expect(() => setWinner(m, 1, 0, 'c')).toThrow('not-in-match');
  });

  it('shuffles without losing anyone', () => {
    const out = shuffled(['a', 'b', 'c', 'd'], () => 0);
    expect([...out].sort()).toEqual(['a', 'b', 'c', 'd']);
  });
});
