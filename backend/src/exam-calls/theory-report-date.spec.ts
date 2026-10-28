import { theoryReportDayStart } from './theory-report-date';
import { nowInChile } from '../schedule/schedule.util';
describe('theory report calendar dates', () => {
  it.each(['2026-01-15', '2026-07-15', '2026-09-06', '2026-04-05'])(
    'finds the first instant in Chile for %s',
    (day) => {
      const boundary = theoryReportDayStart(day);
      expect(nowInChile(boundary).date).toBe(day);
      expect(nowInChile(new Date(boundary.getTime() - 1000)).date < day).toBe(
        true,
      );
    },
  );
  it('uses the seasonal offset instead of UTC midnight', () => {
    expect(theoryReportDayStart('2026-01-15').toISOString()).toBe(
      '2026-01-15T03:00:00.000Z',
    );
    expect(theoryReportDayStart('2026-07-15').toISOString()).toBe(
      '2026-07-15T04:00:00.000Z',
    );
  });
});
