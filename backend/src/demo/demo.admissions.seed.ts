import { subDays } from 'date-fns';
import { CONSENT_KINDS, CONSENT_VERSIONS } from '../consents/consents.catalog';
import {
  demoDayOffset,
  type DemoSeedContext,
  type DemoSeedDb,
} from './demo.seed-types';
import { demoEmail } from './demo.catalog';

/** Inert examples: no public token, account invitation, email or actual enrollment. */
export async function seedDemoAdmissions(db: DemoSeedDb, ctx: DemoSeedContext) {
  const { dojoId, professorId, now, today } = ctx;
  const decisions = CONSENT_KINDS.map((kind) => ({
    kind,
    granted: kind !== 'IMAGE_USE',
    version: CONSENT_VERSIONS[kind],
    textSnapshot:
      'Registro ficticio de la escuela de ejemplo; no constituye una autorización de una persona real.',
  }));
  const common = {
    dojoId,
    accessMode: 'MANAGED' as const,
    contactPhone: '+56 9 0000 0000',
    relation: 'Madre',
    forChild: true,
    emergencyName: 'Contacto ficticio de la demo',
    emergencyPhone: '+56 9 0000 0000',
    decisions,
    status: 'PENDING_REVIEW',
    verifiedAt: subDays(now, 2),
    createdAt: subDays(now, 3),
    stageUpdatedAt: subDays(now, 1),
  };
  await db.enrollmentRequest.create({
    data: {
      ...common,
      studentName: 'Lucía Demo · ejemplo de inscripción',
      studentRut: '00000000-0',
      birthDate: new Date('2017-04-12T00:00:00.000Z'),
      contactName: 'Apoderada ficticia de Lucía',
      contactEmail: demoEmail('inscripcion.lucia'),
      reviewStage: 'DOCUMENTS',
      stageNote:
        'Ejemplo: revisar la documentación antes de coordinar una clase de prueba.',
    },
  });
  const trialSlot = ctx.slots.find((slot) => slot.key === 'ninos-jue')!;
  const daysAhead =
    (trialSlot.weekday - (((today.getUTCDay() + 6) % 7) + 1) + 7) % 7 || 7;
  await db.trialOffer.create({ data: { dojoId, slotId: trialSlot.id } });
  await db.enrollmentRequest.create({
    data: {
      ...common,
      studentName: 'Nicolás Demo · ejemplo de clase de prueba',
      studentRut: '00000000-1',
      birthDate: new Date('2015-09-16T00:00:00.000Z'),
      contactName: 'Apoderada ficticia de Nicolás',
      contactEmail: demoEmail('inscripcion.nicolas'),
      reviewStage: 'TRIAL',
      trialSlotId: trialSlot.id,
      trialDate: demoDayOffset(today, daysAhead),
      trialReservedAt: subDays(now, 1),
      reviewedById: professorId,
      stageNote:
        'Reserva ficticia para mostrar la coordinación de una clase de prueba. No genera una matrícula.',
    },
  });
}
