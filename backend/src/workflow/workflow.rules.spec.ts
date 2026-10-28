import { BadRequestException } from '@nestjs/common';
import { cleanPreference } from './workflow.rules';
import {
  personalizeTheory,
  validateTheory,
} from '../exam-calls/exam-theory.rules';
import {
  assertNoResourceConflicts,
  ResourceSession,
} from './resource-calendar';
describe('daily workflow rules', () => {
  it('bounds personal preferences and removes duplicate favorite keys', () => {
    expect(
      cleanPreference('FAVORITES', { keys: ['schedule', 'schedule'] }),
    ).toEqual({ keys: ['schedule'] });
    for (const [kind, value] of [
      ['BAD', {}],
      ['NOTES', []],
      [
        'NOTES',
        { templates: [{ id: 'x', title: 'ok', text: 'ok', kind: 'BAD' }] },
      ],
      ['FAVORITES', { keys: ['../admin'] }],
      [
        'IMPORT_BANK',
        {
          formats: [{ id: 'x', name: 'Bank', columns: { unknown: 'Header' } }],
        },
      ],
      ['FAVORITES', { keys: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }],
    ] as [string, unknown][])
      expect(() => cleanPreference(kind, value)).toThrow(BadRequestException);
    expect(
      cleanPreference('NOTES', {
        templates: [
          {
            id: 'one',
            title: ' Ausencia ',
            text: ' Aviso registrado ',
            kind: 'JUSTIFICATION',
          },
        ],
      }),
    ).toEqual({
      templates: [
        {
          id: 'one',
          title: 'Ausencia',
          text: 'Aviso registrado',
          kind: 'JUSTIFICATION',
        },
      ],
    });
    expect(
      cleanPreference('IMPORT_PAYMENT', {
        formats: [
          { id: 'x', name: 'Libro', columns: { date: 'Día', email: 'Correo' } },
        ],
      }),
    ).toEqual({
      formats: [
        { id: 'x', name: 'Libro', columns: { date: 'Día', email: 'Correo' } },
      ],
    });
  });
  it('generates a subset without replacement and preserves the correct answer after shuffling', () => {
    const original = validateTheory({
      title: 'Examen',
      minimumPercent: 70,
      maxAttempts: 2,
      daysToComplete: 7,
      questionCount: 2,
      randomizeQuestions: true,
      randomizeOptions: true,
      questions: Array.from({ length: 4 }, (_, i) => ({
        id: `10000000-0000-4000-8000-00000000000${i}`,
        text: `Pregunta ${i}`,
        options: ['Correcta', 'Incorrecta', 'Otra'],
        correctIndex: 0,
      })),
    });
    const before = JSON.stringify(original),
      variant = personalizeTheory(original, () => 0);
    expect(variant.questions).toHaveLength(2);
    expect(new Set(variant.questions.map((q) => q.id)).size).toBe(2);
    for (const q of variant.questions)
      expect(q.options[q.correctIndex]).toBe('Correcta');
    expect(JSON.stringify(original)).toBe(before);
    expect(validateTheory(variant)).toEqual(variant);
    expect(() => validateTheory({ ...original, questionCount: 5 })).toThrow();
    expect(() =>
      validateTheory({ ...original, randomizeOptions: 'yes' }),
    ).toThrow();
  });
  it('allows adjacent reservations and rejects overlapping rooms or instructors without foreign details', () => {
    const a: ResourceSession = {
      date: '2026-10-29',
      startTime: '18:00',
      endTime: '19:00',
      slotId: 'a',
      spaceId: 'room',
      instructorId: 'teacher',
      spaceName: 'Tatami',
      instructorName: 'Docente',
      title: 'Clase A',
      replacement: false,
      note: '',
      planIds: ['a'],
    };
    expect(() =>
      assertNoResourceConflicts([
        a,
        { ...a, slotId: 'b', startTime: '19:00', endTime: '20:00' },
      ]),
    ).not.toThrow();
    expect(() =>
      assertNoResourceConflicts([
        a,
        { ...a, spaceId: 'other', startTime: '18:30' },
      ]),
    ).toThrow('Coinciden');
    expect(() =>
      assertNoResourceConflicts([
        a,
        { ...a, instructorId: 'other', startTime: '18:30' },
      ]),
    ).toThrow('Coinciden');
    expect(() =>
      assertNoResourceConflicts(
        [
          a,
          { ...a, title: 'Secret school', spaceId: null, startTime: '18:30' },
        ],
        true,
      ),
    ).toThrow('El instructor tiene otra asignación en ese horario.');
  });
});
