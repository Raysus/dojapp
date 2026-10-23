import { DojoRole } from '@prisma/client';
import {
  classNotice,
  classSlot,
  examNotice,
  feeNotice,
  shiftDay,
  wantsFeeReminder,
} from './push.rules';

describe('push reminders', () => {
  it('reminds about class the evening before and the morning of', () => {
    expect(classSlot(18)).toBe('eve');
    expect(classSlot(8)).toBe('day');
    expect(classSlot(12)).toBeNull();
  });

  it('reminds about fees at 9', () => {
    expect(wantsFeeReminder(9)).toBe(true);
    expect(wantsFeeReminder(8)).toBe(false);
  });

  it('moves a calendar day without drifting the month', () => {
    expect(shiftDay('2026-09-30', 1)).toBe('2026-10-01');
  });

  it('writes a class notice for the student and the professor', () => {
    const student = classNotice({
      when: 'eve',
      title: 'Kata',
      time: '19:30',
      place: 'Tatami',
      dojoName: 'Hombu',
      dojoId: 'dojo-1',
      role: DojoRole.STUDENT,
    });
    expect(student.title).toBe('Mañana hay clase');
    expect(student.body).toBe('Kata · 19:30 · Tatami · Hombu');
    expect(student.url).toBe('/student#eventos');

    const staff = classNotice({
      when: 'day',
      title: 'Kata',
      time: null,
      place: null,
      dojoName: 'Hombu',
      dojoId: 'dojo-1',
      role: DojoRole.PROFESSOR,
    });
    expect(staff.title).toBe('Hoy hay clase');
    expect(staff.url).toBe('/dojos/dojo-1/attendance');
  });

  it('writes an exam notice and a fee notice', () => {
    expect(
      examNotice({
        dojoName: 'Hombu',
        gradeName: '1er kyu',
        notes: 'Lleva bogu',
      }),
    ).toEqual({
      title: 'Te llamaron a examen',
      body: 'Hombu · 1er kyu · Lleva bogu',
      url: '/student#examen',
    });
    expect(
      feeNotice({
        dueToday: true,
        title: 'Marzo',
        categoryLabel: 'Mensualidad',
        dojoId: 'dojo-1',
      }).url,
    ).toBe('/dojos/dojo-1/finance');
  });
});
