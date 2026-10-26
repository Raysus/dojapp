import {
  classDate,
  chileClassInstant,
  confirmationDeadline,
} from './class-participation.rules';
describe('Class confirmation civil time', () => {
  it.each(['2026-02-30', '2026-13-01', '2026-1-01', '../2026', ''])(
    'rejects malformed dates %s',
    (value) => expect(() => classDate(value)).toThrow(),
  );
  it('closes exactly 30 minutes before morning and afternoon classes', () => {
    expect(confirmationDeadline('2026-10-26', '09:00').toISOString()).toBe(
      '2026-10-26T11:30:00.000Z',
    );
    expect(confirmationDeadline('2026-10-26', '18:00').toISOString()).toBe(
      '2026-10-26T20:30:00.000Z',
    );
  });
  it('uses the winter Chile offset, independently of host timezone', () =>
    expect(chileClassInstant('2026-07-06', '09:00').toISOString()).toBe(
      '2026-07-06T13:00:00.000Z',
    ));
  it('rejects nonexistent civil times at the daylight saving transition', () =>
    expect(() => chileClassInstant('2026-09-06', '00:30')).toThrow());
  it.each(['24:00', '09:60', '9:00', ''])('rejects invalid times %s', (value) =>
    expect(() => chileClassInstant('2026-10-26', value)).toThrow(),
  );
});
