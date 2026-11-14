/* A real API with a disposable database. Never run against an operational database. */
const { spawnSync } = require('node:child_process');
const { mkdirSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const database = new URL(process.env.DATABASE_URL || 'postgres://invalid');
if (!['localhost', '127.0.0.1'].includes(database.hostname) || database.pathname !== '/dojirapp_browser_qa') {
  throw new Error('Browser QA requires the disposable local dojirapp_browser_qa database');
}
Object.assign(process.env, {
  NODE_ENV: 'test', JEST_WORKER_ID: 'browser-qa', REDIS_URL: '', RESEND_API_KEY: '',
  JWT_SECRET: 'browser-qa-local-only-jwt-secret-do-not-use-in-production',
  MFA_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
  MP_CLIENT_ID: 'browser-local', MP_CLIENT_SECRET: 'browser-local', API_PUBLIC_URL: 'http://127.0.0.1:3309', PORT: '3309', HOST: '127.0.0.1',
  CORS_ORIGIN: 'http://127.0.0.1:4174', APP_PUBLIC_URL: 'http://127.0.0.1:4174',
});
const migration = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], {
  cwd: path.resolve(__dirname, '..'), env: process.env, stdio: 'inherit',
});
if (migration.status !== 0) process.exit(migration.status || 1);
async function start() {
  const { PrismaClient } = require('@prisma/client');
  const bcrypt = require('bcrypt');
  const { encryptSecret } = require('../dist/src/auth/mfa.service');
  const { CONSENT_KINDS, CONSENT_VERSIONS } = require('../dist/src/consents/consents.catalog');
  const db = new PrismaClient();
  const suffix = randomUUID().slice(0, 8);
  const password = 'Browser-QA-Only-2026!';
  const hashed = await bcrypt.hash(password, 4);
  const fixtureAccounts = [];
  let reportingSchool;
  const makeUser = (role, name, prefix = role.toLowerCase()) => db.user.create({ data: {
    role, name, email: `${prefix}-${suffix}@example.test`, password: hashed,
    emailVerifiedAt: new Date(), birthDate: new Date('1990-01-01'),
    processorAgreementAcceptedAt: new Date(), processorAgreementVersion: '2026-09-30',
  } });
  try {
    const teacher = await makeUser('PROFESSOR', 'Profesor QA');
    const admin = await makeUser('ADMIN', 'Administrador QA');
    const approvingAdmin = await makeUser('ADMIN', 'Administrador aprobador QA', 'approving-admin');
    const enrollmentReviewer = await makeUser('GUARDIAN', 'Revisor de inscripciones QA', 'enrollment-reviewer');
    const student = await makeUser('STUDENT', 'Alumno QA');
    const guardian = await makeUser('GUARDIAN', 'Apoderado QA');
    const outsider = await db.user.create({ data: {
      role: 'PROFESSOR', name: 'Otro profesor QA', email: `outsider-${suffix}@example.test`,
      password: hashed, birthDate: new Date('1990-01-01'), emailVerifiedAt: new Date(),
    } });
    const style = await db.style.create({ data: { name: `QA ${suffix}`, art: 'Karate' } });
    const grade = await db.grade.create({ data: { styleId: style.id, name: 'Blanco QA', order: 1 } });
    const nextGrade = await db.grade.create({ data: { styleId: style.id, name: 'Amarillo QA', order: 2 } });
    const schools = [];
    const slugs = [];
    const { BILLING_PLANS } = require('../dist/src/billing/plans.catalog');
    for (const plan of BILLING_PLANS) await db.billingPlan.upsert({ where: { id: plan.id }, create: plan, update: {} });
    for (const purpose of ['online', 'offline', 'participation']) {
      const school = await db.dojo.create({ data: { name: `Escuela QA ${purpose}`, slug: `qa-${purpose}-${suffix}`, styleId: style.id, enrollmentOpen: true } });
      schools.push(school.id);
      slugs.push(school.slug);
      await db.dojoMembership.createMany({ data: [
        { userId: teacher.id, dojoId: school.id, role: 'PROFESSOR' },
        { userId: student.id, dojoId: school.id, role: 'STUDENT' },
      ] });
      await db.studentGrade.create({ data: { userId: student.id, dojoId: school.id, gradeId: grade.id } });
      await db.consentRecord.createMany({ data: CONSENT_KINDS.map(kind => ({
        userId: student.id, dojoId: school.id, kind, granted: true, version: CONSENT_VERSIONS[kind],
        source: 'SELF', recordedById: student.id, signerName: student.name,
      })) });
    }
    await db.guardianLink.create({ data: { guardianId: guardian.id, studentId: student.id, dojoId: schools[0], relation: 'Madre', createdById: teacher.id, paymentResponsible: true } });
    await db.guardianLink.create({ data: { guardianId: guardian.id, studentId: student.id, dojoId: schools[2], relation: 'Madre', createdById: teacher.id } });
    const { nowInChile } = require('../dist/src/schedule/schedule.util');
    const today = nowInChile();
    const classDate = today.date;
    const tomorrow = new Date(new Date(classDate + 'T00:00:00Z').getTime() + 86400000).toISOString().slice(0, 10);
    const participationSlot = await db.classSlot.create({ data: { dojoId: schools[2], weekday: new Date(tomorrow + 'T00:00:00Z').getUTCDay() || 7, startTime: '18:00', name: 'Confirmación QA', rosterConfigured: true, studentIds: [student.id] } });
    const hourParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Santiago', hour:'2-digit', minute:'2-digit', hourCycle:'h23' }).format(new Date());
    const qrSlot = await db.classSlot.create({ data: { dojoId: schools[2], weekday: new Date(classDate + 'T00:00:00Z').getUTCDay() || 7, startTime: hourParts, name: 'Llegada QR QA', rosterConfigured: true, studentIds: [student.id] } });
    const theoryExam = await db.examCall.create({ data: { dojoId: schools[2], userId: student.id, calledById: teacher.id, targetGradeId: nextGrade.id, theoryRequired:true, theoryDeadline:new Date(Date.now()+7*86400000), theoryAssignment: { create: { dojoId:schools[2], studentId:student.id, snapshot: { title:'Teoría sin conexión QA', minimumPercent:60, maxAttempts:2, daysToComplete:7, questions:[{id:randomUUID(),text:'¿Qué corresponde antes de entrenar?',options:['Saludar','Salir del dojo'],correctIndex:0}] } } } } });
    const requirement = await db.enrollmentRequirement.create({ data: { dojoId: schools[0], title: 'Certificado QA', forStudents: true, required: false, expiryRequired: true } });
    const exam = await db.examCall.create({ data: { dojoId: schools[0], userId: student.id, calledById: teacher.id, targetGradeId: nextGrade.id } });
    await db.dojoPaymentAccount.create({ data: { dojoId: schools[0], externalUserId: 'qa-seller', accessToken: encryptSecret('qa-seller'), expiresAt: new Date(Date.now() + 120 * 86400000), connectedById: teacher.id } });
    const due = await db.ledgerEntry.create({ data: { dojoId: schools[0], studentId: student.id, createdById: teacher.id, kind: 'INCOME', category: 'OTHER', title: 'Cobro navegador QA', amountCents: 30000, occurredOn: new Date() } });
    const wizardSchools = [];
    for (const purpose of ['wizard', 'concurrent', 'finance-race']) {
      const school = await db.dojo.create({ data: { name: `Escuela QA ${purpose}`, slug: `qa-${purpose}-${suffix}`, styleId: style.id } });
      await db.dojoMembership.create({ data: { dojoId: school.id, userId: teacher.id, role: 'PROFESSOR' } });
      wizardSchools.push(school.id);
    }
    const operationsTeacher = await makeUser('PROFESSOR', 'Docente de jornada QA', 'day-teacher');
    const operationsGuardian = await makeUser('GUARDIAN', 'Familia de jornada QA', 'day-guardian');
    const operationsStudents = await Promise.all([
      makeUser('STUDENT', 'Alumno de pase QA', 'day-student'),
      makeUser('STUDENT', 'Alumno en espera QA', 'day-waitlisted'),
    ]);
    fixtureAccounts.push(admin, approvingAdmin, enrollmentReviewer, teacher, student, guardian, outsider, operationsTeacher, operationsGuardian, ...operationsStudents);
    const operationsSchool = await db.dojo.create({
      data: { name: 'Escuela de jornada QA', slug: `qa-school-day-${suffix}`, styleId: style.id },
    });
    reportingSchool = operationsSchool.id;
    const weeklyFrom = new Date(classDate);
    weeklyFrom.setUTCDate(weeklyFrom.getUTCDate() - ((weeklyFrom.getUTCDay() + 6) % 7));
    const previousWeek = new Date(weeklyFrom.getTime() - 7 * 86400000);
    await db.schoolReportSchedule.create({ data: {
      dojoId: reportingSchool, cadence: 'WEEKLY', nextFrom: previousWeek, nextDueOn: weeklyFrom,
    } });
    await db.attendance.create({ data: {
      dojoId: reportingSchool, userId: operationsStudents[0].id, takenById: operationsTeacher.id,
      date: previousWeek, present: true,
    } });
    await db.classIncident.create({ data: {
      id: randomUUID(), dojoId: reportingSchool, occurredOn: previousWeek, category: 'OTHER', facts: 'Registro de QA vencido',
      actionTaken: 'Medida ficticia de QA', followUp: 'Cierre ficticio de QA', closedAt: new Date(Date.now() - 181 * 86400000),
    } });
    for (const learner of operationsStudents) {
      await db.dojoMembership.create({ data: { dojoId: operationsSchool.id, userId: learner.id, role: 'STUDENT' } });
      await db.consentRecord.createMany({ data: CONSENT_KINDS.map(kind => ({
        userId: learner.id, dojoId: operationsSchool.id, kind, granted: true, version: CONSENT_VERSIONS[kind],
        source: 'SELF', recordedById: learner.id, signerName: learner.name,
      })) });
    }
    await db.dojoMembership.create({ data: { dojoId: operationsSchool.id, userId: operationsTeacher.id, role: 'PROFESSOR' } });
    await db.guardianLink.create({ data: {
      dojoId: operationsSchool.id, guardianId: operationsGuardian.id, studentId: operationsStudents[0].id,
      relation: 'Madre', createdById: operationsTeacher.id,
    } });
    const currentSlot = await db.classSlot.create({ data: {
      dojoId: operationsSchool.id, weekday: new Date(classDate).getUTCDay() || 7, startTime: '00:00',
      name: 'Clase de jornada QA', rosterConfigured: true, studentIds: [operationsStudents[0].id],
    } });
    const nextSlot = await db.classSlot.create({ data: {
      dojoId: operationsSchool.id, weekday: new Date(tomorrow).getUTCDay() || 7, startTime: '18:00',
      name: 'Próxima clase QA',
    } });
    const enrollment = await db.enrollmentRequest.create({ data: {
      dojoId: operationsSchool.id, studentName: 'Postulante jornada QA', studentRut: '22.222.222-2',
      birthDate: new Date('1990-01-01'), accessMode: 'INDEPENDENT', contactName: 'Postulante jornada QA',
      contactEmail: `applicant-${suffix}@example.test`, contactPhone: '912345678',
      forChild: false, emergencyName: 'Contacto QA', emergencyPhone: '987654321',
      decisions: CONSENT_KINDS.map(kind => ({ kind, version: CONSENT_VERSIONS[kind], granted: true })),
      status: 'PENDING_REVIEW', reviewStage: 'TRIAL', verifiedAt: new Date(), trialDate: new Date(classDate),
      medicalNotes: 'Datos ficticios fuera de gestión delegada',
    } });
    const out = path.resolve(__dirname, '../../frontend/.tmp');
    mkdirSync(out, { recursive: true });
    writeFileSync(path.join(out, 'browser-fixture.json'), JSON.stringify({
      wizardSchools, admin: admin.email, approvingAdmin: approvingAdmin.email, enrollmentReviewer: enrollmentReviewer.email,
      teacher: teacher.email, student: student.email, outsider: outsider.email, guardian: guardian.email, requirementId: requirement.id, examId: exam.id,
      participationSlotId:participationSlot.id, qrSlotId:qrSlot.id, classDate, tomorrow, theoryExamId:theoryExam.id,
      studentId: student.id, schools, slugs, gradeId: grade.id, dueId: due.id, password,
      operations: {
        teacher: operationsTeacher.email, guardian: operationsGuardian.email,
        students: operationsStudents.map(({ id, email }) => ({ id, email })),
        school: operationsSchool.id, currentSlot: currentSlot.id, nextSlot: nextSlot.id, enrollment: enrollment.id,
      },
    }));
  } finally {
    await db.$disconnect();
  }
  // External transports are local test doubles; HTTP routes, JWT, guards and database are real.
  const { Test } = require('@nestjs/testing');
  const { AppModule } = require('../dist/src/app.module');
  const { configureApp } = require('../dist/src/bootstrap');
  const { AuthService } = require('../dist/src/auth/auth.service');
  const { ScheduledSchoolReportsService } = require('../dist/src/school-day/scheduled-school-reports.service');
  const { ClassIncidentsService } = require('../dist/src/school-day/class-incidents.service');
  const { MailService } = require('../dist/src/mail/mail.service');
  const { MercadoPagoClient } = require('../dist/src/billing/mercadopago.client');
  const out = path.resolve(__dirname, '../../frontend/.tmp');
  const mailbox = [];
  writeFileSync(path.join(out, 'browser-mailbox.json'), '[]');
  const providerPayments = new Map();
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MailService).useValue({
      enabled: true,
      send: async message => {
        mailbox.push(message);
        writeFileSync(path.join(out, 'browser-mailbox.json'), JSON.stringify(mailbox));
        return true;
      },
    })
    .overrideProvider(MercadoPagoClient).useValue({
      createPreference: async (_token, body) => {
        providerPayments.set(body.external_reference, [{
          id: `qa-${body.external_reference}`, status: 'approved', external_reference: body.external_reference,
          transaction_amount: body.items.reduce((sum, item) => sum + item.unit_price, 0),
          currency_id: 'CLP', date_approved: new Date().toISOString(),
        }]);
        return { id: `pref-${body.external_reference}`, init_point: body.back_urls.success };
      },
      findPayments: async (_token, reference) => providerPayments.get(reference) || [],
    })
    .compile();
  // API permission tests use signed sessions for the disposable fixtures. Tests
  // that exercise the browser login still submit passwords through the real UI.
  const auth = module.get(AuthService);
  const apiSessions = await Promise.all(fixtureAccounts.map(async ({ id, email }) => {
    const { access_token } = await auth.issueTokensForUser(id);
    return [email, access_token];
  }));
  writeFileSync(path.join(out, 'browser-api-tokens.json'), JSON.stringify(Object.fromEntries(apiSessions)), { mode: 0o600 });
  const app = configureApp(module.createNestApplication({ logger: false }));
  await module.get(ScheduledSchoolReportsService).generateDue();
  await module.get(ScheduledSchoolReportsService).generateDue();
  if (reportingSchool) {
    const { count } = await module.get(ClassIncidentsService).prune();
    if (!count) throw new Error('Browser QA did not prune the expired incident');
  }
  await app.listen(3309, '127.0.0.1');
}
start().catch(error => { console.error(error); process.exit(1); });
