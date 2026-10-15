import type { AttendanceDraftItem } from './attendanceDraft';

export type AttendanceConflict = { local: AttendanceDraftItem; remote?: AttendanceDraftItem };
export type AttendanceReview = { items: AttendanceDraftItem[]; conflicts: AttendanceConflict[] };

export function sameAttendance(a: { present: boolean; late?: boolean }, b: { present: boolean; late?: boolean }) {
  return Boolean(a.present || a.late) === Boolean(b.present || b.late) && Boolean(a.late) === Boolean(b.late);
}

/** Merge disjoint changes; disagreements retain both copies for explicit instructor review. */
export function reviewAttendance(local: AttendanceDraftItem[], remote: AttendanceDraftItem[]): AttendanceReview {
  const byId = new Map(remote.map(row => [row.userId, row]));
  const conflicts: AttendanceConflict[] = [];
  const items = local.map(row => {
    const current = byId.get(row.userId);
    if (!current) { conflicts.push({ local: row }); return row; }
    let chosen = row;
    if (sameAttendance(row, current)) chosen = current;
    else if (row.version !== undefined && row.version === current.version) chosen = row;
    else if (row.baseline && sameAttendance(row, row.baseline)) chosen = current;
    else if (row.baseline && sameAttendance(current, row.baseline)) chosen = row;
    else if (current.version == null) chosen = row;
    else conflicts.push({ local: row, remote: current });
    return { ...chosen, version: current.version ?? null, baseline: { present: current.present, late: current.late } };
  });
  return { items, conflicts };
}
