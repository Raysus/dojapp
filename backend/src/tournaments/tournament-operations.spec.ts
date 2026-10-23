import { BadRequestException, ConflictException } from '@nestjs/common';
import { assertMatchOperation } from './tournament-operations';

describe('Tournament live operations', () => {
  const entries = ['a', 'b', 'c', 'd'].map((id) => ({
    id,
    userId: id,
    name: id,
    clubName: 'Dojo',
  }));
  const bout = {
    id: 'm1',
    akaEntryId: 'a',
    aoEntryId: 'b',
    winnerEntryId: null,
    tatami: '1',
    scheduledTime: '10:00',
    durationMinutes: 5,
    operationStatus: 'PENDING',
  };
  it('rejects overlapping blocks on the same tatami', () => {
    expect(() =>
      assertMatchOperation(
        bout,
        [
          {
            ...bout,
            id: 'm2',
            akaEntryId: 'c',
            aoEntryId: 'd',
            scheduledTime: '10:04',
          },
        ],
        entries,
      ),
    ).toThrow(ConflictException);
  });
  it('allows adjacent blocks and simultaneous matches on different tatamis', () => {
    expect(() =>
      assertMatchOperation(
        bout,
        [{ ...bout, id: 'm2', scheduledTime: '10:05' }],
        entries,
      ),
    ).not.toThrow();
    expect(() =>
      assertMatchOperation(
        bout,
        [{ ...bout, id: 'm2', tatami: '2', akaEntryId: 'c', aoEntryId: 'd' }],
        entries,
      ),
    ).not.toThrow();
  });
  it('detects the same student across categories and tatamis', () => {
    expect(() =>
      assertMatchOperation(
        bout,
        [{ ...bout, id: 'm2', tatami: '2', akaEntryId: 'a-other' }],
        [...entries, { ...entries[0], id: 'a-other' }],
      ),
    ).toThrow(ConflictException);
  });
  it('detects matching guests by name and club', () => {
    expect(() =>
      assertMatchOperation(
        bout,
        [{ ...bout, id: 'm2', tatami: '2', akaEntryId: 'guest' }],
        [
          { ...entries[0], userId: null },
          ...entries.slice(1),
          { id: 'guest', userId: null, name: ' A ', clubName: 'DOJO' },
        ],
      ),
    ).toThrow(ConflictException);
  });
  it('rejects active competitor collisions even without planned times', () => {
    expect(() =>
      assertMatchOperation(
        { ...bout, operationStatus: 'CALLED', scheduledTime: null },
        [{ ...bout, id: 'm2', operationStatus: 'IN_PROGRESS', tatami: '2' }],
        entries,
      ),
    ).toThrow(ConflictException);
  });
  it('allows calling the next pair while another pair is fighting', () => {
    expect(() =>
      assertMatchOperation(
        { ...bout, operationStatus: 'CALLED', scheduledTime: null },
        [
          {
            ...bout,
            id: 'm2',
            operationStatus: 'IN_PROGRESS',
            akaEntryId: 'c',
            aoEntryId: 'd',
          },
        ],
        entries,
      ),
    ).not.toThrow();
  });
  it('requires two fighters and a tatami before calling', () => {
    expect(() =>
      assertMatchOperation(
        { ...bout, aoEntryId: null, operationStatus: 'CALLED' },
        [],
        entries,
      ),
    ).toThrow(BadRequestException);
    expect(() =>
      assertMatchOperation(
        { ...bout, tatami: null, operationStatus: 'CALLED' },
        [],
        entries,
      ),
    ).toThrow(BadRequestException);
  });
  it('rejects blocks that end on the next day', () => {
    expect(() =>
      assertMatchOperation({ ...bout, scheduledTime: '23:59' }, [], entries),
    ).toThrow(BadRequestException);
  });
});
