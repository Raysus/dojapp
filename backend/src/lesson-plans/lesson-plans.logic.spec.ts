import {
  cleanBlocks,
  readBlocks,
  slotMinutes,
  totalMinutes,
} from './lesson-plans.logic';

describe('lesson plan blocks', () => {
  it('reads stored blocks and drops broken rows', () => {
    const blocks = readBlocks([
      { kind: 'WARMUP', minutes: 10, notes: ' Trote y movilidad ' },
      { kind: 'DANCE', minutes: 5 },
      { kind: 'KIHON', minutes: 0 },
      { kind: 'KATA', minutes: 999, notes: 3 },
      'nope',
    ]);
    expect(blocks).toEqual([
      { kind: 'WARMUP', minutes: 10, notes: 'Trote y movilidad' },
      { kind: 'KATA', minutes: 180, notes: '' },
    ]);
    expect(readBlocks(null)).toEqual([]);
  });

  it('adds up the minutes', () => {
    expect(
      totalMinutes(
        cleanBlocks([
          { kind: 'WARMUP', minutes: 10 },
          { kind: 'KIHON', minutes: 20, notes: 'Oi zuki' },
          { kind: 'CLOSING', minutes: 5 },
        ]),
      ),
    ).toBe(35);
  });

  it('measures the class length from the schedule', () => {
    expect(slotMinutes('18:30', '20:00')).toBe(90);
    expect(slotMinutes('18:30', null)).toBeNull();
    expect(slotMinutes('20:00', '19:00')).toBeNull();
  });
});
