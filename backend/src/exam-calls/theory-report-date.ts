import { nowInChile } from '../schedule/schedule.util';
/** First instant of a validated Chilean calendar day, including DST days without midnight. */
export function theoryReportDayStart(day: string) {
  let low = Date.parse(day) - 86400000,
    high = Date.parse(day) + 86400000;
  while (low < high) {
    const middle = Math.floor((low + high) / 2000) * 1000;
    if (nowInChile(new Date(middle)).date < day) low = middle + 1000;
    else high = middle;
  }
  return new Date(low);
}
