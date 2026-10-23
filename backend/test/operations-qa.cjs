/* Run only against a disposable local PostgreSQL database. No payment or message is sent. */
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const database = new URL(process.env.DATABASE_URL || 'postgres://invalid');
if (
  !['localhost', '127.0.0.1'].includes(database.hostname) ||
  !database.pathname.endsWith('/operations_qa')
)
  throw new Error('Requires the disposable local operations_qa database');
process.env.JWT_SECRET =
  'operations-local-only-jwt-secret-do-not-use-in-production';
process.env.MFA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.MP_CLIENT_ID = 'operations-local';
process.env.MP_CLIENT_SECRET = 'operations-local';
process.env.JEST_WORKER_ID = 'operations';
process.env.RESEND_API_KEY = '';
process.env.APP_PUBLIC_URL = 'http://127.0.0.1:5173';
process.env.API_PUBLIC_URL = 'http://127.0.0.1:3307';
const { Test } = require('@nestjs/testing');
const { ValidationPipe } = require('@nestjs/common');
const { AppModule } = require('../dist/src/app.module');
const { PrismaService } = require('../dist/src/prisma/prisma.service');
const { MercadoPagoClient } = require('../dist/src/billing/mercadopago.client');
const { MailService } = require('../dist/src/mail/mail.service');
const {
  FeePaymentsService,
} = require('../dist/src/fee-payments/fee-payments.service');
const {
  FamilyReportsService,
} = require('../dist/src/family-operations/family-reports.service');
const { PushService } = require('../dist/src/push/push.service');
const { encryptSecret } = require('../dist/src/auth/mfa.service');
const bcrypt = require('bcrypt');
const preferenceMap = new Map(),
  paymentMap = new Map();
const mp = {
  createPreference: async (_token, body) => {
    const id = randomUUID();
    const pref = {
      id,
      init_point: `https://www.mercadopago.cl/operations-example/${id}`,
      ...body,
    };
    preferenceMap.set(id, pref);
    return pref;
  },
  findPayments: async (_token, reference) => paymentMap.get(reference) ?? [],
  getPayment: async (_token, id) =>
    [...paymentMap.values()].flat().find((p) => String(p.id) === id),
  getPreference: async (_token, id) => preferenceMap.get(id),
  expirePreference: async (_token, id) => {
    const p = preferenceMap.get(id);
    p.expires = true;
    p.expiration_date_to = new Date(Date.now() - 60000).toISOString();
    return p;
  },
};
async function main() {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MercadoPagoClient)
    .useValue(mp)
    .overrideProvider(MailService)
    .useValue({ enabled: false, send: async () => false })
    .compile();
  const app = module.createNestApplication({ logger: false });
  app.enableCors({
    origin: ['http://127.0.0.1:5173', 'http://localhost:5173'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  await app.init();
  const db = app.get(PrismaService),
    payments = app.get(FeePaymentsService),
    reports = app.get(FamilyReportsService);
  const suffix = randomUUID().slice(0, 8);
  const password = await bcrypt.hash('LocalOnly-Operations-6165', 10);
  const makeUser = (role, name, extra = {}) =>
    db.user.create({
      data: {
        role,
        name,
        email: `${role.toLowerCase()}-${suffix}-${randomUUID().slice(0, 4)}@example.invalid`,
        password,
        emailVerifiedAt: new Date(),
        birthDate: new Date('1980-01-01'),
        ...extra,
      },
    });
  const teacher = await makeUser('PROFESSOR', 'Profesor de prueba');
  const guardian = await makeUser('GUARDIAN', 'Apoderada de prueba');
  const stranger = await makeUser('GUARDIAN', 'Otra familia');
  const kids = await Promise.all(
    ['Tomás de prueba', 'Martina de prueba'].map((name) =>
      makeUser('STUDENT', name, {
        accessMode: 'MANAGED',
        birthDate: new Date('2016-01-01'),
      }),
    ),
  );
  const style = await db.style.create({
    data: { name: `Shotokan QA ${suffix}`, art: 'Karate' },
  });
  const dojo = await db.dojo.create({
    data: {
      name: 'Dojo Operación de Prueba',
      slug: `operacion-${suffix}`,
      styleId: style.id,
      enrollmentOpen: true,
    },
  });
  const grade = await db.grade.create({
    data: { styleId: style.id, name: 'Cinturón blanco', order: 1 },
  });
  const target = await db.grade.create({
    data: { styleId: style.id, name: 'Cinturón amarillo', order: 2 },
  });
  await db.dojoMembership.create({
    data: { userId: teacher.id, dojoId: dojo.id, role: 'PROFESSOR' },
  });
  for (const kid of kids) {
    await db.dojoMembership.create({
      data: { userId: kid.id, dojoId: dojo.id, role: 'STUDENT' },
    });
    await db.studentGrade.create({
      data: { userId: kid.id, dojoId: dojo.id, gradeId: grade.id },
    });
    await db.guardianLink.create({
      data: {
        dojoId: dojo.id,
        studentId: kid.id,
        guardianId: guardian.id,
        createdById: teacher.id,
        paymentResponsible: true,
      },
    });
  }
  await db.classSlot.create({
    data: {
      dojoId: dojo.id,
      weekday: 2,
      name: 'Clase de prueba',
      startTime: '18:00',
      endTime: '19:00',
      studentIds: kids.map((k) => k.id),
      rosterConfigured: true,
    },
  });
  await db.dojoPaymentAccount.create({
    data: {
      dojoId: dojo.id,
      externalUserId: 'qa-local',
      accessToken: encryptSecret('qa-token'),
      expiresAt: new Date(Date.now() + 365 * 86400000),
      connectedById: teacher.id,
    },
  });
  const charge = (kid, title = 'Mensualidad de prueba') =>
    db.ledgerEntry.create({
      data: {
        dojoId: dojo.id,
        studentId: kid.id,
        createdById: teacher.id,
        kind: 'INCOME',
        category: 'MONTHLY_FEE',
        title,
        status: 'PENDING',
        amountCents: 30000,
        occurredOn: new Date('2026-10-20'),
      },
    });
  const entries = await Promise.all(kids.map((k) => charge(k)));
  const ids = entries.map((e) => e.id);
  const first = await payments.startFamilyCheckout(dojo.id, guardian.id, ids);
  assert.match(first.url, /^https:\/\/www.mercadopago.cl/);
  assert.equal(
    (
      await payments.startFamilyCheckout(
        dojo.id,
        guardian.id,
        [...ids].reverse(),
      )
    ).url,
    first.url,
  );
  await assert.rejects(
    payments.startFamilyCheckout(dojo.id, guardian.id, [ids[0]]),
  );
  await assert.rejects(payments.startFamilyCheckout(dojo.id, stranger.id, ids));
  let root = await db.feeCheckout.findFirst({ where: { entryId: ids[0] } });
  root = await db.feeCheckout.findUniqueOrThrow({
    where: { id: root.groupId },
  });
  const paymentId = Date.now();
  const approved = {
    id: paymentId,
    status: 'approved',
    external_reference: root.id,
    transaction_amount: 60000,
    currency_id: 'CLP',
  };
  await assert.rejects(
    payments.applyPayment(root, { ...approved, transaction_amount: 1 }),
  );
  assert.equal(
    await db.ledgerEntry.count({ where: { id: { in: ids }, status: 'PAID' } }),
    0,
  );
  await Promise.all([
    payments.applyPayment(root, approved),
    payments.applyPayment(root, approved),
  ]);
  assert.equal(
    await db.ledgerEntry.count({ where: { id: { in: ids }, status: 'PAID' } }),
    2,
  );
  assert.equal(
    await db.feeCheckout.count({
      where: { groupId: root.id, paymentId: String(paymentId) },
    }),
    1,
  );
  assert.equal(
    await db.auditEvent.count({
      where: { entityId: root.id, action: 'family.checkout.sync' },
    }),
    1,
  );
  console.log(
    'OK pago conjunto: autoridad, reintentos, selección parcial, monto e idempotencia concurrente',
  );
  const lateEntry = await charge(kids[0], 'Cobro para conciliación');
  await payments.startFamilyCheckout(dojo.id, guardian.id, [lateEntry.id]);
  let late = await db.feeCheckout.findFirst({
    where: { entryId: lateEntry.id },
  });
  const pref = preferenceMap.get(late.preferenceId);
  pref.expiration_date_to = new Date(Date.now() - 3600000).toISOString();
  await payments.reconcile(dojo.id, late.id, teacher.id);
  late = await db.feeCheckout.findUniqueOrThrow({ where: { id: late.id } });
  assert.ok(late.reconciledAt);
  await db.ledgerEntry.update({
    where: { id: lateEntry.id },
    data: { amountCents: 20000 },
  });
  await payments.applyPayment(late, {
    ...approved,
    id: paymentId + 1,
    external_reference: late.id,
    transaction_amount: 30000,
  });
  assert.equal(
    (await db.ledgerEntry.findUnique({ where: { id: lateEntry.id } })).status,
    'PENDING',
  );
  assert.equal(
    (await db.feeCheckout.findUnique({ where: { id: late.id } })).paymentStatus,
    'completed_requires_review',
  );
  console.log(
    'OK conciliación: vencimiento verificado, historial y pago tardío con saldo cambiado',
  );
  const draft = {
    period: '2026-10',
    summary: 'Avances ficticios',
    goals: 'Objetivos ficticios',
    publish: false,
  };
  const saved = await reports.save(dojo.id, kids[0].id, teacher.id, draft);
  assert.equal(saved.report.noticePending, false);
  const published = await reports.save(dojo.id, kids[0].id, teacher.id, {
    ...draft,
    publish: true,
    expectedUpdatedAt: saved.report.updatedAt.toISOString(),
  });
  assert.equal(published.report.noticePending, true);
  assert.equal(published.report.noticeVersion, 1);
  const revision = await reports.save(dojo.id, kids[0].id, teacher.id, {
    ...draft,
    publish: true,
    expectedUpdatedAt: published.report.updatedAt.toISOString(),
  });
  assert.equal(revision.report.noticeVersion, 1);
  await assert.rejects(reports.published(dojo.id, kids[0].id, stranger.id));
  assert.equal(
    (await reports.published(dojo.id, kids[0].id, guardian.id)).length,
    1,
  );
  const withdrawn = await reports.save(dojo.id, kids[0].id, teacher.id, {
    ...draft,
    expectedUpdatedAt: revision.report.updatedAt.toISOString(),
  });
  assert.equal(withdrawn.report.noticePending, false);
  assert.equal(
    (await reports.published(dojo.id, kids[0].id, guardian.id)).length,
    0,
  );
  console.log(
    'OK informes: borrador privado, publicación, versiones, retiro y vínculos familiares',
  );
  // A fresh school has no subscription yet. Approval must create it on the
  // same transaction connection that holds the school lock, without waiting
  // on its own foreign-key lock through the global Prisma connection.
  const {
    EnrollmentService,
  } = require('../dist/src/enrollment/enrollment.service');
  const { BILLING_PLANS } = require('../dist/src/billing/plans.catalog');
  const {
    CONSENT_KINDS,
    CONSENT_VERSIONS,
    consentText,
  } = require('../dist/src/consents/consents.catalog');
  for (const plan of BILLING_PLANS)
    await db.billingPlan.upsert({
      where: { id: plan.id },
      create: plan,
      update: {},
    });
  const freshSchool = await db.dojo.create({
    data: { name: 'QA first enrollment', styleId: style.id },
  });
  await db.dojoMembership.create({
    data: { dojoId: freshSchool.id, userId: teacher.id, role: 'PROFESSOR' },
  });
  assert.equal(
    await db.dojoSubscription.count({ where: { dojoId: freshSchool.id } }),
    0,
  );
  const enrollment = await db.enrollmentRequest.create({
    data: {
      dojoId: freshSchool.id,
      studentName: 'QA first enrollee',
      studentRut: '11111111-1',
      birthDate: new Date('2016-01-01'),
      accessMode: 'MANAGED',
      contactName: guardian.name,
      contactEmail: guardian.email,
      contactPhone: '912345678',
      relation: 'Madre',
      forChild: true,
      emergencyName: 'QA emergency',
      emergencyPhone: '987654321',
      decisions: CONSENT_KINDS.map((kind) => ({
        kind,
        granted: kind !== 'IMAGE_USE',
        version: CONSENT_VERSIONS[kind],
        textSnapshot: consentText(kind),
      })),
      status: 'PENDING_REVIEW',
      reviewStage: 'READY',
      verifiedAt: new Date(),
    },
  });
  const admissions = app.get(EnrollmentService);
  const approvedEnrollment = await admissions.review(
    freshSchool.id,
    enrollment.id,
    teacher.id,
    { status: 'APPROVED', gradeId: grade.id },
  );
  assert.ok(approvedEnrollment.studentId);
  const repeats = await Promise.all(
    [1, 2, 3].map(() =>
      admissions.review(freshSchool.id, enrollment.id, teacher.id, {
        status: 'APPROVED',
        gradeId: grade.id,
      }),
    ),
  );
  assert.ok(
    repeats.every(
      (result) =>
        result.studentId === approvedEnrollment.studentId &&
        result.invitation === null,
    ),
  );
  assert.equal(
    await db.dojoMembership.count({
      where: { dojoId: freshSchool.id, role: 'STUDENT' },
    }),
    1,
  );
  assert.equal(
    await db.dojoSubscription.count({ where: { dojoId: freshSchool.id } }),
    1,
  );
  assert.equal(
    await db.consentRecord.count({
      where: { dojoId: freshSchool.id, userId: approvedEnrollment.studentId },
    }),
    3,
  );
  assert.equal(
    await db.auditEvent.count({
      where: { entityId: enrollment.id, action: 'ENROLLMENT_APPROVED' },
    }),
    1,
  );
  console.log(
    'OK primera matrícula sin suscripción previa: transacción sin autobloqueo y reintentos concurrentes idempotentes',
  );
  const manualSchool = await db.dojo.create({
    data: { name: 'QA first managed profile', styleId: style.id },
  });
  await db.dojoMembership.create({
    data: { dojoId: manualSchool.id, userId: teacher.id, role: 'PROFESSOR' },
  });
  const { StudentsService } = require('../dist/src/students/students.service');
  const managed = await app
    .get(StudentsService)
    .addStudentToDojo(manualSchool.id, teacher.id, {
      name: 'QA managed profile',
      rut: '18194675-K',
      birthDate: '2016-01-01',
      accessMode: 'MANAGED',
      gradeId: grade.id,
      guardian: {
        name: guardian.name,
        email: guardian.email,
        relation: 'Madre',
        password: 'LocalOnly-Operations-6165',
      },
    });
  assert.equal(
    await db.dojoSubscription.count({ where: { dojoId: manualSchool.id } }),
    1,
  );
  assert.equal(
    await db.dojoMembership.count({
      where: { dojoId: manualSchool.id, userId: managed.id, role: 'STUDENT' },
    }),
    1,
  );

  const fullSchool = await db.dojo.create({
    data: { name: 'QA school without seats', styleId: style.id },
  });
  await db.dojoMembership.create({
    data: { dojoId: fullSchool.id, userId: teacher.id, role: 'PROFESSOR' },
  });
  const fullPlan = await db.billingPlan.create({
    data: {
      slug: `qa-full-${suffix}`,
      name: 'QA full plan',
      maxActiveStudents: 1,
      priceCents: 0,
      sortOrder: 99,
      features: [],
    },
  });
  await db.dojoSubscription.create({
    data: { dojoId: fullSchool.id, planId: fullPlan.id },
  });
  await db.dojoMembership.create({
    data: { dojoId: fullSchool.id, userId: kids[0].id, role: 'STUDENT' },
  });
  const blockedRequest = await db.enrollmentRequest.create({
    data: {
      ...enrollment,
      id: randomUUID(),
      dojoId: fullSchool.id,
      studentRut: '7000008-3',
    },
  });
  await assert.rejects(
    admissions.review(fullSchool.id, blockedRequest.id, teacher.id, {
      status: 'APPROVED',
      gradeId: grade.id,
    }),
    /admite hasta 1/,
  );
  assert.equal(await db.user.count({ where: { rut: '7000008-3' } }), 0);
  assert.equal(
    await db.dojoMembership.count({
      where: { dojoId: fullSchool.id, role: 'STUDENT' },
    }),
    1,
  );
  assert.equal(
    (
      await db.enrollmentRequest.findUniqueOrThrow({
        where: { id: blockedRequest.id },
      })
    ).status,
    'PENDING_REVIEW',
  );
  console.log(
    'OK alta manual sin suscripción y rollback completo de una matrícula sin cupos',
  );

  await app.listen(3307, '127.0.0.1');
  const response = await fetch('http://127.0.0.1:3307/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: teacher.email,
      password: 'LocalOnly-Operations-6165',
    }),
  });
  assert.equal(response.status, 200);
  const auth = await response.json();
  assert.ok(auth.access_token);
  const checked = await fetch(
    `http://127.0.0.1:3307/dojos/${dojo.id}/payments/reconciliation`,
    { headers: { authorization: `Bearer ${auth.access_token}` } },
  );
  assert.equal(checked.status, 200);
  assert.ok((await checked.json()).some((c) => c.id === late.id));
  const denied = await fetch(
    `http://127.0.0.1:3307/dojos/${dojo.id}/payments/reconciliation`,
  );
  assert.equal(denied.status, 401);
  require('node:fs').writeFileSync(
    '/tmp/dojirapp-operations-qa.json',
    JSON.stringify({
      dojoId: dojo.id,
      slug: dojo.slug,
      teacherEmail: teacher.email,
      guardianEmail: guardian.email,
      kids: kids.map((k) => k.id),
      gradeId: grade.id,
      targetGradeId: target.id,
    }),
  );
  console.log(
    'OK API autenticada y migraciones reales. Datos ficticios listos para revisión en escritorio.',
  );
  if (!process.argv.includes('--serve')) await app.close();
}
main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
