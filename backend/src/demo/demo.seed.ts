import { isMinor } from '../authorization/student-access';
import {
  ContentType,
  DojoRole,
  ExamCallStatus,
  FeeAgreementMode,
  LedgerKind,
  LedgerStatus,
  UserRole,
  type PrismaClient,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { startOfDay, subDays, subMonths } from 'date-fns';
import {
  CONSENT_KINDS,
  CONSENT_SOURCE,
  CONSENT_VERSIONS,
} from '../consents/consents.catalog';
import { newCertificateCode } from '../exam-calls/exam-rubric';
import {
  chileMonth,
  dueDate,
  monthlyAmount,
  periodLabel,
  periodStart,
} from '../fees/fees.util';
import { PROCESSOR_AGREEMENT_VERSION } from '../users/users.controller';
import { nowInChile } from '../schedule/schedule.util';
import { seedDemoLearning } from './demo.learning.seed';
import { sampleDocument, seedDemoOperations } from './demo.operations.seed';
import { seedDemoAdmissions } from './demo.admissions.seed';
import { demoDayOffset, type DemoSeedDb } from './demo.seed-types';
import {
  DEMO_DOJO_NAME,
  DEMO_DOJO_SLUG,
  DEMO_FEE_AGREEMENTS,
  DEMO_FEE_PLANS,
  DEMO_GUARDIAN,
  DEMO_GUARDIAN_KIDS,
  DEMO_PROFESSOR,
  DEMO_SLOTS,
  DEMO_STUDENTS,
  DEMO_STYLE,
  demoEmail,
  isDemoEmail,
  type DemoRole,
} from './demo.catalog';

const ATTENDANCE_WEEKS = 8;
const BILLING_PLAN_ID = 'plan-escuela';

/** Same input, same number in [0, 1): the demo looks the same after every reset. */
function chance(...parts: Array<string | number>): number {
  const hex = createHash('sha256')
    .update(parts.join('|'))
    .digest('hex')
    .slice(0, 8);
  return parseInt(hex, 16) / 0x1_0000_0000;
}

function previousMonth(period: string): string {
  const [y, m] = period.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** 1 = lunes … 7 = domingo, like ClassSlot.weekday. */
const isoWeekday = (date: Date) => ((date.getUTCDay() + 6) % 7) + 1;

/** First `weekday` at least `minDays` after `from`. */
function nextWeekday(from: Date, weekday: number, minDays: number) {
  const start = demoDayOffset(from, minDays);
  return demoDayOffset(start, (weekday - isoWeekday(start) + 7) % 7);
}

export type DemoSeedResult = {
  dojoId: string;
  logins: Record<DemoRole, string>;
};

/**
 * Builds (or rebuilds) the example school. Accounts are upserted; everything that depends on
 * dates is wiped and recreated around `now`, so the demo never looks stale.
 */
export async function seedDemoSchool(
  prisma: PrismaClient,
  now = new Date(),
): Promise<DemoSeedResult> {
  return prisma.$transaction(
    async (tx) => {
      // Serialize resets across API instances and keep the example visible until the rebuild commits.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${DEMO_DOJO_SLUG}))::text AS lock`;
      return rebuildDemoSchool(tx, now);
    },
    { maxWait: 10_000, timeout: 60_000 },
  );
}

async function rebuildDemoSchool(
  prisma: DemoSeedDb,
  now: Date,
): Promise<DemoSeedResult> {
  const existing = await prisma.dojo.findUnique({
    where: { slug: DEMO_DOJO_SLUG },
    select: {
      memberships: { select: { user: { select: { email: true } } } },
      guardianLinks: {
        select: {
          guardian: { select: { email: true } },
          student: { select: { email: true } },
        },
      },
    },
  });
  if (
    existing &&
    (existing.memberships.some((member) => !isDemoEmail(member.user.email)) ||
      existing.guardianLinks.some(
        (link) =>
          !isDemoEmail(link.guardian.email) || !isDemoEmail(link.student.email),
      ))
  ) {
    throw new Error(
      'La escuela de ejemplo contiene cuentas ajenas a la demo; no se modificó.',
    );
  }
  const style = await prisma.style.findUnique({
    where: { name: DEMO_STYLE },
    include: {
      grades: { orderBy: { order: 'asc' }, select: { id: true, name: true } },
    },
  });
  if (!style || style.grades.length < 11) {
    throw new Error(`Falta el estilo ${DEMO_STYLE} en el catálogo`);
  }
  const grades = style.grades;
  const period = chileMonth(now);
  const today = new Date(`${nowInChile(now).date}T00:00:00.000Z`);

  const dojoData = {
    name: DEMO_DOJO_NAME,
    styleId: style.id,
    organizationId: null,
    feeDueDay: 5,
    feeAutoDues: true,
    feeDuesFrom: period,
    pageEnabled: true,
    pageAbout:
      'Escuela de ejemplo de Dojirapp. Así se ve la página pública de una escuela: quiénes son, el horario de la semana y el formulario para pedir una clase de prueba.',
    trialOpen: true,
  };
  const dojo = await prisma.dojo.upsert({
    where: { slug: DEMO_DOJO_SLUG },
    update: dojoData,
    create: { slug: DEMO_DOJO_SLUG, ...dojoData },
  });
  const dojoId = dojo.id;

  const unusablePassword = await bcrypt.hash(
    randomBytes(32).toString('hex'),
    10,
  );
  const upsertUser = (
    handle: string,
    name: string,
    role: UserRole,
    birthDate: Date | null,
  ) =>
    prisma.user.upsert({
      where: { email: demoEmail(handle) },
      update: {
        name,
        role,
        birthDate,
        accessMode:
          role === UserRole.STUDENT && isMinor(birthDate)
            ? 'SHARED'
            : 'INDEPENDENT',
        mustChangePassword: false,
        mfaEnabledAt: null,
        emailVerifiedAt: now,
      },
      create: {
        email: demoEmail(handle),
        password: unusablePassword,
        name,
        role,
        birthDate,
        accessMode:
          role === UserRole.STUDENT && isMinor(birthDate)
            ? 'SHARED'
            : 'INDEPENDENT',
        emailVerifiedAt: now,
      },
      select: { id: true },
    });

  const professor = await upsertUser(
    DEMO_PROFESSOR.handle,
    DEMO_PROFESSOR.name,
    UserRole.PROFESSOR,
    null,
  );
  await prisma.user.update({
    where: { id: professor.id },
    data: {
      processorAgreementAcceptedAt: now,
      processorAgreementVersion: PROCESSOR_AGREEMENT_VERSION,
    },
  });
  const credentialBytes = sampleDocument('instructor-credential');
  const credentialData = {
    grade: '3.er dan · Ejemplo',
    discipline: 'Karate Shotokan',
    awardingBody: 'Entidad ficticia de la demostración',
    status: 'PENDING' as const,
    version: randomUUID(),
    documentName: 'grado-docente-ejemplo-sin-validez.pdf',
    documentMime: 'application/pdf',
    documentSize: credentialBytes.byteLength,
    documentBytes: credentialBytes,
    documentUploadedAt: now,
    reviewNote: null,
    reviewedAt: null,
    reviewedById: null,
  };
  await prisma.instructorCredential.upsert({
    where: { userId: professor.id },
    create: { userId: professor.id, ...credentialData },
    update: credentialData,
  });
  await prisma.instructorCredentialEvent.deleteMany({
    where: { userId: professor.id },
  });
  await prisma.instructorCredentialEvent.create({
    data: {
      userId: professor.id,
      actorId: professor.id,
      action: 'DEMO_EXAMPLE',
      detail: {
        example: true,
        status: 'PENDING',
        note: 'Datos y respaldo ficticios sin validez oficial.',
      },
      createdAt: now,
    },
  });
  const guardian = await upsertUser(
    DEMO_GUARDIAN.handle,
    DEMO_GUARDIAN.name,
    UserRole.GUARDIAN,
    null,
  );
  const students = await Promise.all(
    DEMO_STUDENTS.map(async (person) => ({
      ...person,
      id: (
        await upsertUser(
          person.handle,
          person.name,
          UserRole.STUDENT,
          new Date(
            Date.UTC(person.birthYear, (person.name.length * 5) % 12, 10),
          ),
        )
      ).id,
    })),
  );
  const userIds = [professor.id, guardian.id, ...students.map((s) => s.id)];

  // Dependencies are removed within the same transaction, scoped to the synthetic dojo.
  await prisma.stockMaintenance.deleteMany({ where: { dojoId } });
  await prisma.stockItem.deleteMany({ where: { dojoId } });
  await prisma.familySurvey.deleteMany({ where: { dojoId } });
  await prisma.examTheoryQuestionnaire.deleteMany({ where: { dojoId } });
  await prisma.studentFamilyReport.deleteMany({ where: { dojoId } });
  await prisma.learningGoal.deleteMany({ where: { dojoId } });
  await prisma.examReadiness.deleteMany({ where: { dojoId } });
  await prisma.careCase.deleteMany({ where: { dojoId } });
  await prisma.studentDocument.deleteMany({ where: { dojoId } });
  await prisma.groupChangeRequest.deleteMany({ where: { dojoId } });
  await prisma.schoolAnnouncement.deleteMany({ where: { dojoId } });
  await prisma.enrollmentRequest.deleteMany({ where: { dojoId } });
  await prisma.enrollmentRequirement.deleteMany({ where: { dojoId } });
  await prisma.trainingCycle.deleteMany({ where: { dojoId } });
  await prisma.cycleTemplate.deleteMany({ where: { dojoId } });
  await prisma.lessonPlan.deleteMany({ where: { dojoId } });
  await prisma.classClosure.deleteMany({ where: { dojoId } });
  await prisma.classException.deleteMany({ where: { dojoId } });
  await prisma.classVacation.deleteMany({ where: { dojoId } });
  await prisma.trialOffer.deleteMany({ where: { dojoId } });
  await prisma.budgetLine.deleteMany({ where: { dojoId } });
  await prisma.pickupAuthorization.deleteMany({ where: { dojoId } });
  await prisma.gradePromotion.deleteMany({ where: { dojoId } });
  await prisma.examCall.deleteMany({ where: { dojoId } });
  await prisma.absenceNotice.deleteMany({ where: { dojoId } });
  await prisma.attendance.deleteMany({ where: { dojoId } });
  await prisma.ledgerEntry.deleteMany({ where: { dojoId } });
  await prisma.dojoEvent.deleteMany({ where: { dojoId } });
  await prisma.consentRecord.deleteMany({ where: { dojoId } });
  await prisma.studentFee.deleteMany({ where: { dojoId } });
  await prisma.feePlan.deleteMany({ where: { dojoId } });
  await prisma.feeAgreement.deleteMany({ where: { dojoId } });
  await prisma.classSlot.deleteMany({ where: { dojoId } });
  await prisma.gradeRequirement.deleteMany({ where: { dojoId } });
  await prisma.studentProfile.deleteMany({ where: { dojoId } });
  await prisma.guardianLink.deleteMany({ where: { dojoId } });
  await prisma.studentProgressSnapshot.deleteMany({ where: { dojoId } });
  await prisma.stripeAward.deleteMany({ where: { dojoId } });
  await prisma.studentFollowUp.deleteMany({ where: { dojoId } });
  await prisma.budoRecord.deleteMany({ where: { dojoId } });
  await prisma.studentContent.deleteMany({ where: { content: { dojoId } } });
  await prisma.content.deleteMany({ where: { dojoId } });
  await prisma.studentGrade.deleteMany({ where: { dojoId } });
  await prisma.userStyle.deleteMany({
    where: { userId: { in: userIds }, styleId: style.id },
  });
  await prisma.dojoMembership.deleteMany({ where: { dojoId } });

  await prisma.dojoSubscription.upsert({
    where: { dojoId },
    update: { planId: BILLING_PLAN_ID },
    create: { dojoId, planId: BILLING_PLAN_ID },
  });

  await prisma.dojoMembership.create({
    data: {
      userId: professor.id,
      dojoId,
      role: DojoRole.PROFESSOR,
      createdAt: subMonths(now, 72),
    },
  });
  for (const s of students) {
    const inGradeMonths = Math.min(s.months, 3 + (s.handle.length % 5));
    await prisma.dojoMembership.create({
      data: {
        userId: s.id,
        dojoId,
        role: s.instructor ? DojoRole.INSTRUCTOR : DojoRole.STUDENT,
        createdAt: subMonths(now, s.months),
      },
    });
    await prisma.studentGrade.create({
      data: {
        userId: s.id,
        dojoId,
        gradeId: grades[s.grade].id,
        createdAt: subMonths(now, inGradeMonths),
      },
    });
    await prisma.userStyle.create({
      data: { userId: s.id, styleId: style.id, gradeId: grades[s.grade].id },
    });
  }

  for (let order = 0; order <= 8; order++) {
    await prisma.gradeRequirement.create({
      data: {
        dojoId,
        gradeId: grades[order].id,
        minMonths: order < 3 ? 3 : 6,
        minClasses: order < 3 ? 20 : 36,
      },
    });
  }

  const slots = await Promise.all(
    DEMO_SLOTS.map(async (slot) => ({
      ...slot,
      id: (
        await prisma.classSlot.create({
          data: {
            dojoId,
            weekday: slot.weekday,
            startTime: slot.startTime,
            endTime: slot.endTime,
            name: slot.name,
            rosterConfigured: true,
            capacity: slot.kids === null ? 24 : 16,
            studentIds: students
              .filter(
                (student) =>
                  !student.instructor &&
                  (slot.kids === null || student.kids === slot.kids) &&
                  !(
                    slot.key === 'ninos-jue' && student.handle === 'martin.soto'
                  ),
              )
              .map((student) => student.id),
          },
          select: { id: true },
        })
      ).id,
    })),
  );

  const attendance: Array<{
    dojoId: string;
    userId: string;
    takenById: string;
    date: Date;
    present: boolean;
    late: boolean;
    slotId: string;
  }> = [];
  for (let back = ATTENDANCE_WEEKS * 7; back >= 1; back--) {
    const day = demoDayOffset(today, -back);
    for (const slot of slots.filter((sl) => sl.weekday === isoWeekday(day))) {
      for (const s of students) {
        if (slot.kids !== null && slot.kids !== s.kids) continue;
        if (subMonths(now, s.months) > day) continue;
        const roll = chance(s.handle, slot.key, back);
        attendance.push({
          dojoId,
          userId: s.id,
          takenById: professor.id,
          date: day,
          present: roll < s.attendance,
          late: roll < s.attendance && chance('late', s.handle, back) < 0.08,
          slotId: slot.id,
        });
      }
    }
  }
  await prisma.attendance.createMany({ data: attendance });

  const contents = await Promise.all(
    [
      {
        title: 'Etiqueta del dojo',
        body: [
          'Saluda al entrar y al salir del tatami.',
          'Llega cinco minutos antes, con el gi limpio y las uñas cortas.',
          'Sin joyas ni relojes durante la clase.',
          'Si llegas tarde, espera en el borde hasta que el profesor te indique pasar.',
        ].join('\n'),
        staffOnly: false,
      },
      {
        title: 'Cómo funcionan los exámenes',
        body: [
          'Hay dos exámenes de grado al año.',
          'El profesor te avisa por la app cuando cumples la asistencia y el tiempo en tu grado.',
          'Revisa los requisitos de tu próximo grado en tu perfil.',
        ].join('\n'),
        staffOnly: false,
      },
      {
        title: 'Antes de cada clase',
        body: [
          'Trae agua y una toalla.',
          'Avisa al profesor si tienes alguna lesión o molestia.',
        ].join('\n'),
        staffOnly: false,
      },
      {
        title: 'Notas para instructores',
        body: [
          'Toma la lista en los primeros diez minutos.',
          'Los niños nuevos parten con el grupo de Isidora.',
        ].join('\n'),
        staffOnly: true,
      },
    ].map((c) =>
      prisma.content.create({
        data: {
          ...c,
          type: ContentType.TEXT,
          styleId: style.id,
          dojoId,
          createdById: professor.id,
        },
        select: { id: true, staffOnly: true },
      }),
    ),
  );
  const studentContents = contents.filter((c) => !c.staffOnly);
  await prisma.studentContent.createMany({
    data: students.flatMap((s) =>
      studentContents
        .filter((_, i) => chance('content', s.handle, i) < s.attendance)
        .map((c) => ({ userId: s.id, contentId: c.id, completed: true })),
    ),
  });

  const byHandle = new Map(students.map((s) => [s.handle, s]));
  const camila = byHandle.get('alumno')!;
  const benjamin = byHandle.get('benjamin.herrera')!;
  const passedOn = subMonths(now, 4);
  const passed = await prisma.examCall.create({
    data: {
      dojoId,
      userId: camila.id,
      calledById: professor.id,
      targetGradeId: grades[camila.grade].id,
      status: ExamCallStatus.PASSED,
      calledAt: subDays(passedOn, 21),
      resolvedAt: passedOn,
      resolvedById: professor.id,
      certificateNumber: 1,
      certificateCode: newCertificateCode(),
    },
  });
  await prisma.gradePromotion.create({
    data: {
      userId: camila.id,
      dojoId,
      fromGradeId: grades[camila.grade - 1].id,
      toGradeId: grades[camila.grade].id,
      examCallId: passed.id,
      promotedById: professor.id,
      promotedAt: passedOn,
    },
  });
  await prisma.studentGrade.update({
    where: { userId_dojoId: { userId: camila.id, dojoId } },
    data: { createdAt: passedOn },
  });
  await prisma.examCall.create({
    data: {
      dojoId,
      userId: benjamin.id,
      calledById: professor.id,
      targetGradeId: grades[benjamin.grade + 1].id,
      calledAt: subDays(now, 5),
      notes: 'Repasar kata antes del examen',
    },
  });

  await prisma.dojoEvent.createMany({
    data: [
      {
        dojoId,
        createdById: professor.id,
        title: 'Examen de grado',
        body: 'Examen para quienes recibieron el aviso. Trae el gi limpio y llega 20 minutos antes.',
        date: nextWeekday(today, 6, 14),
        time: '10:30',
        place: 'Dojo Kaizen',
      },
      {
        dojoId,
        createdById: professor.id,
        title: 'Clase abierta para familias',
        body: 'Las familias pueden mirar la clase de niños desde el borde del tatami.',
        date: nextWeekday(today, 4, 5),
        time: '18:00',
        place: 'Dojo Kaizen',
      },
    ],
  });

  for (const kid of DEMO_GUARDIAN_KIDS) {
    await prisma.guardianLink.create({
      data: {
        guardianId: guardian.id,
        studentId: byHandle.get(kid)!.id,
        dojoId,
        relation: 'Madre',
        paymentResponsible: true,
        createdById: professor.id,
      },
    });
  }

  await prisma.studentProfile.createMany({
    data: students.map((s) => ({
      userId: s.id,
      dojoId,
      emergencyName: DEMO_GUARDIAN_KIDS.includes(s.handle)
        ? DEMO_GUARDIAN.name
        : 'Contacto de ejemplo',
      emergencyPhone: '+56 9 0000 0000',
      medicalNotes:
        s.handle === 'martin.soto' ? 'Asma leve: trae su inhalador.' : null,
    })),
  });

  await prisma.consentRecord.createMany({
    data: students.flatMap((s) =>
      CONSENT_KINDS.map((kind) => {
        const minor = s.birthYear > now.getUTCFullYear() - 18;
        const byGuardian = DEMO_GUARDIAN_KIDS.includes(s.handle);
        return {
          userId: s.id,
          dojoId,
          kind,
          granted: kind === 'IMAGE_USE' ? !minor : true,
          version: CONSENT_VERSIONS[kind],
          source: byGuardian
            ? CONSENT_SOURCE.GUARDIAN
            : minor
              ? CONSENT_SOURCE.STAFF
              : CONSENT_SOURCE.SELF,
          recordedById: byGuardian ? guardian.id : minor ? professor.id : s.id,
          signerName: byGuardian ? DEMO_GUARDIAN.name : null,
          signerIsGuardian: byGuardian,
          createdAt: subMonths(now, Math.min(s.months, 2)),
        };
      }),
    ),
  });

  const plans = new Map<
    string,
    { id: string; amountCents: number; name: string }
  >();
  for (const p of DEMO_FEE_PLANS) {
    const row = await prisma.feePlan.create({
      data: {
        dojoId,
        name: p.name,
        description: p.description,
        amountCents: p.amountCents,
        isDefault: p.isDefault,
      },
    });
    plans.set(p.key, row);
  }
  const agreements = new Map<
    string,
    { id: string; name: string; mode: FeeAgreementMode; value: number }
  >();
  for (const a of DEMO_FEE_AGREEMENTS) {
    const row = await prisma.feeAgreement.create({
      data: {
        dojoId,
        name: a.name,
        description: a.description,
        mode: a.mode,
        value: a.value,
      },
    });
    agreements.set(a.key, row);
  }

  const ledger: Array<{
    dojoId: string;
    createdById: string;
    kind: LedgerKind;
    status: LedgerStatus;
    category: string;
    title: string;
    note?: string | null;
    amountCents: number;
    occurredOn: Date;
    dueOn?: Date | null;
    paidOn?: Date | null;
    studentId?: string;
    period?: string;
  }> = [];
  const periods = [
    previousMonth(previousMonth(period)),
    previousMonth(period),
    period,
  ];
  for (const s of students) {
    const plan = plans.get(s.plan)!;
    const agreement = s.agreement ? agreements.get(s.agreement)! : null;
    await prisma.studentFee.create({
      data: {
        userId: s.id,
        dojoId,
        planId: s.plan === 'general' ? null : plan.id,
        agreementId: agreement?.id ?? null,
      },
    });
    const amount =
      monthlyAmount(plan.amountCents, agreement) ?? plan.amountCents;
    periods.forEach((p, i) => {
      if (periodStart(p) < startOfDay(subMonths(now, s.months))) return;
      const current = i === periods.length - 1;
      const late =
        !current && i === periods.length - 2 && chance('debt', s.handle) < 0.2;
      const paid = !current
        ? !late
        : chance('paid', s.handle, p) < 0.4 && s.handle !== 'alumno';
      const due = dueDate(p, 5);
      ledger.push({
        dojoId,
        createdById: professor.id,
        kind: LedgerKind.INCOME,
        status: paid ? LedgerStatus.PAID : LedgerStatus.PENDING,
        category: 'mensualidad',
        title: `Mensualidad ${periodLabel(p)} · ${s.name}`,
        note: agreement ? `${plan.name} · ${agreement.name}` : plan.name,
        amountCents: amount,
        occurredOn: periodStart(p),
        dueOn: due,
        paidOn: paid ? (due < today ? due : today) : null,
        studentId: s.id,
        period: p,
      });
    });
  }
  for (const p of periods) {
    const start = periodStart(p);
    const rentDue = dueDate(p, 1);
    ledger.push({
      dojoId,
      createdById: professor.id,
      kind: LedgerKind.EXPENSE,
      status: rentDue <= today ? LedgerStatus.PAID : LedgerStatus.PENDING,
      category: 'arriendo',
      title: `Arriendo del local ${periodLabel(p)}`,
      amountCents: 280_000,
      occurredOn: start,
      dueOn: rentDue,
      paidOn: rentDue <= today ? rentDue : null,
    });
  }
  ledger.push({
    dojoId,
    createdById: professor.id,
    kind: LedgerKind.EXPENSE,
    status: LedgerStatus.PAID,
    category: 'equipamiento',
    title: 'Guantes y protecciones para niños',
    amountCents: 96_000,
    occurredOn: demoDayOffset(today, -20),
    paidOn: demoDayOffset(today, -20),
  });
  await prisma.ledgerEntry.createMany({ data: ledger });

  const context = {
    dojoId,
    professorId: professor.id,
    guardianId: guardian.id,
    now,
    today,
    period,
    grades,
    students,
    slots,
  };
  await seedDemoOperations(prisma, context);
  await seedDemoLearning(prisma, context);
  await seedDemoAdmissions(prisma, context);

  return {
    dojoId,
    logins: {
      profesor: professor.id,
      alumno: camila.id,
      apoderado: guardian.id,
    },
  };
}
