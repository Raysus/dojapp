/** Disposable PostgreSQL validation; never loads workers or external payment/message transports. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient, UserRole } from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthorizationService } from '../src/authorization/authorization.service';
import { PermissionsService } from '../src/authorization/permissions.service';
import { ResourcesService } from '../src/workflow/resources.service';
import { WorkflowService } from '../src/workflow/workflow.service';
import { RecordImportsService } from '../src/record-imports/record-imports.service';
import { ExamTheoryService } from '../src/exam-calls/exam-theory.service';
import { theoryForNewCall } from '../src/exam-calls/exam-theory.rules';
import {
  resourceSessions,
  syncResourceCalendar,
} from '../src/workflow/resource-calendar';
import { calendarChanges } from '../src/school-operations/class-calendar';
import { EventsService } from '../src/events/events.service';
import { ScheduleService } from '../src/schedule/schedule.service';
import { ClassVacationsService } from '../src/school-operations/class-vacations.service';
import { SchoolOperationsService } from '../src/school-operations/school-operations.service';
import { nowInChile } from '../src/schedule/schedule.util';
const rejected = (status: number) => (e: unknown) =>
  e instanceof HttpException && e.getStatus() === status;
async function main() {
  const base = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
  assert.equal(base.pathname, '/operations_qa');
  const name = `dojirapp_daily_qa_${Date.now()}_${randomUUID().slice(0, 8)}`,
    admin = new PrismaClient({ datasourceUrl: base.href });
  let db: PrismaClient | undefined,
    created = false,
    checks = 0;
  const ok = (label: string) => {
    checks++;
    console.log('OK ' + label);
  };
  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
    created = true;
    const url = new URL(base);
    url.pathname = '/' + name;
    execFileSync(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
      { env: { ...process.env, DATABASE_URL: url.href }, stdio: 'pipe' },
    );
    db = new PrismaClient({ datasourceUrl: url.href });
    const prisma = db as unknown as PrismaService,
      authz = new AuthorizationService(new PermissionsService(prisma)),
      resources = new ResourcesService(prisma),
      workflow = new WorkflowService(prisma, authz),
      imports = new RecordImportsService(
        prisma,
        authz,
        new ConfigService({
          JWT_SECRET: 'isolated-daily-preview-signing-only',
        }),
      ),
      theory = new ExamTheoryService(prisma, authz),
      events = new EventsService(prisma, authz),
      schedule = new ScheduleService(prisma, authz);
    const today = nowInChile().date,
      shift = (n: number) =>
        new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
    const user = (role: UserRole, name: string) =>
      db!.user.create({
        data: {
          role,
          name,
          email: randomUUID() + '@daily.qa.invalid',
          password: 'not-a-login',
          birthDate: new Date('1990-01-01'),
          accessMode: 'INDEPENDENT',
          emailVerifiedAt: new Date(),
        },
      });
    const [owner, teacher, substitute, outsider, a, b, parent] =
      await Promise.all([
        user('PROFESSOR', 'QA Responsable'),
        user('PROFESSOR', 'QA Instructor'),
        user('PROFESSOR', 'QA Reemplazo'),
        user('PROFESSOR', 'QA Externo'),
        user('STUDENT', 'QA Alumno A'),
        user('STUDENT', 'QA Alumno B'),
        user('GUARDIAN', 'QA Apoderado'),
      ]);
    const style = await db.style.create({
        data: { name: 'Daily QA', art: 'Karate' },
      }),
      school = await db.dojo.create({
        data: {
          name: 'QA Escuela',
          styleId: style.id,
          examTheoryEnabled: true,
        },
      }),
      other = await db.dojo.create({
        data: { name: 'Escuela privada ajena', styleId: style.id },
      });
    await db.dojoMembership.createMany({
      data: [
        { dojoId: school.id, userId: owner.id, role: 'PROFESSOR' },
        { dojoId: school.id, userId: teacher.id, role: 'INSTRUCTOR' },
        { dojoId: school.id, userId: substitute.id, role: 'INSTRUCTOR' },
        { dojoId: other.id, userId: outsider.id, role: 'PROFESSOR' },
        { dojoId: other.id, userId: teacher.id, role: 'INSTRUCTOR' },
        ...[a, b].map((u) => ({
          dojoId: school.id,
          userId: u.id,
          role: 'STUDENT' as const,
        })),
      ],
    });
    await db.guardianLink.createMany({
      data: [a, b].map((u) => ({
        dojoId: school.id,
        studentId: u.id,
        guardianId: parent.id,
        createdById: owner.id,
        paymentResponsible: u.id === a.id,
      })),
    });
    await assert.rejects(
      () => resources.view(school.id, outsider.id),
      rejected(403),
    );
    await assert.rejects(
      () => resources.saveSpace(school.id, a.id, { name: 'Ajeno' }),
      rejected(403),
    );
    ok('resource planning rejects outsiders and students');
    const pref = await workflow.save(
      owner.id,
      school.id,
      'FAVORITES',
      { keys: ['schedule'] },
      null,
    );
    assert.equal(
      (await workflow.read(parent.id, school.id, 'FAVORITES')).payload,
      null,
    );
    await assert.rejects(
      () => workflow.save(owner.id, school.id, 'FAVORITES', { keys: [] }, null),
      rejected(409),
    );
    assert.notEqual(
      (
        await workflow.save(
          owner.id,
          school.id,
          'FAVORITES',
          { keys: [] },
          pref.version,
        )
      ).version,
      pref.version,
    );
    ok('preferences are personal and detect stale device versions');
    const charge = (studentId: string, title: string, amountCents = 10000) =>
      db!.ledgerEntry.create({
        data: {
          dojoId: school.id,
          studentId,
          createdById: owner.id,
          kind: 'INCOME',
          status: 'PENDING',
          category: 'mensualidad',
          title,
          amountCents,
          occurredOn: new Date(today),
        },
      });
    const ca = await charge(a.id, 'QA Mensualidad A'),
      cb = await charge(b.id, 'QA Mensualidad B');
    assert.equal(
      (await workflow.search(teacher.id, 'Mensualidad')).results.filter(
        (r) => r.type === 'Cobro',
      ).length,
      0,
    );
    ok('instructor search does not expose school finances');
    const family = await workflow.search(parent.id, 'Mensualidad');
    assert.equal(family.results.length, 1);
    assert.ok(family.results[0].to.includes(a.id));
    assert.equal(
      (await workflow.search(outsider.id, 'Mensualidad')).results.length,
      0,
    );
    ok(
      'guardian search includes only payments for children under their financial responsibility',
    );
    await db.guardianLink.create({
      data: {
        dojoId: other.id,
        studentId: a.id,
        guardianId: parent.id,
        createdById: owner.id,
        paymentResponsible: true,
      },
    });
    await db.ledgerEntry.create({
      data: {
        dojoId: other.id,
        studentId: a.id,
        createdById: outsider.id,
        kind: 'INCOME',
        category: 'other',
        title: 'QA Mensualidad PRIVADA',
        amountCents: 999,
        occurredOn: new Date(today),
      },
    });
    assert.equal(
      (await workflow.search(parent.id, 'PRIVADA')).results.length,
      0,
    );
    ok('stale cross-school guardian links cannot expose charges');
    const rows = [
        { line: 2, date: today, reference: 'QA-BANK-1', amountCents: 10000 },
        { line: 3, date: today, reference: 'QA-BANK-2', amountCents: 5000 },
      ],
      preview = await imports.previewBank(school.id, owner.id, { rows });
    const selection = (e: typeof ca, line: number, amountCents: number) => ({
      line,
      entryId: e.id,
      amountCents,
      expectedAmountCents: e.amountCents,
      expectedUpdatedAt: e.updatedAt.toISOString(),
    });
    const confirm = {
      rows,
      previewToken: preview.previewToken!,
      selections: [
        selection(ca, 2, 4000),
        selection(cb, 2, 6000),
        selection(ca, 3, 5000),
      ],
    };
    await assert.rejects(
      () =>
        imports.confirmAllocatedBank(school.id, owner.id, {
          ...confirm,
          selections: [selection(ca, 2, 9999)],
        }),
      rejected(400),
    );
    assert.equal(await db.bankAllocation.count(), 0);
    ok('bank allocation requires exact conservation of the source amount');
    const saved = await imports.confirmAllocatedBank(
      school.id,
      owner.id,
      confirm,
    );
    assert.equal(saved.allocations, 3);
    assert.equal(
      (await db.ledgerEntry.findUniqueOrThrow({ where: { id: ca.id } }))
        .amountCents,
      1000,
    );
    assert.equal(
      (await db.ledgerEntry.findUniqueOrThrow({ where: { id: cb.id } }))
        .amountCents,
      4000,
    );
    ok(
      'one transfer can pay siblings and multiple transfers can reduce one charge',
    );
    assert.equal(
      (await imports.confirmAllocatedBank(school.id, owner.id, confirm))
        .repeated,
      true,
    );
    assert.equal(await db.bankAllocation.count(), 3);
    ok('retry does not duplicate bank receipts');
    await assert.rejects(
      () =>
        imports.confirmAllocatedBank(school.id, owner.id, {
          ...confirm,
          selections: [selection(ca, 2, 5000), selection(cb, 2, 5000)],
        }),
      rejected(409),
    );
    ok('consumed transfers cannot be redistributed a second time');
    const remaining = await db.ledgerEntry.findMany({
        where: { id: { in: [ca.id, cb.id] } },
      }),
      finishRows = [
        { line: 2, date: today, reference: 'QA-BANK-3', amountCents: 5000 },
      ],
      finishPreview = await imports.previewBank(school.id, owner.id, {
        rows: finishRows,
      });
    await imports.confirmAllocatedBank(school.id, owner.id, {
      rows: finishRows,
      previewToken: finishPreview.previewToken!,
      selections: remaining.map((e) => selection(e, 2, e.amountCents)),
    });
    const receipts = await db.ledgerEntry.aggregate({
      where: { dojoId: school.id, status: 'PAID' },
      _sum: { amountCents: true },
    });
    assert.equal(receipts._sum.amountCents, 20000);
    assert.equal(
      await db.ledgerEntry.count({
        where: { id: { in: [ca.id, cb.id] }, status: 'PENDING' },
      }),
      0,
    );
    ok(
      'partial receipts plus final settlement exactly equal the original debt',
    );
    const rollbackA = await charge(a.id, 'Rollback A', 10),
      rollbackB = await charge(b.id, 'Rollback B', 7),
      rollbackRows = [
        { line: 2, date: today, reference: 'QA-ROLLBACK', amountCents: 17 },
      ],
      rollbackPreview = await imports.previewBank(school.id, owner.id, {
        rows: rollbackRows,
      });
    await db.$executeRawUnsafe(
      `CREATE FUNCTION qa_fail_allocation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."amountCents"=7 THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`,
    );
    await db.$executeRawUnsafe(
      'CREATE TRIGGER qa_allocation_failure BEFORE INSERT ON "BankAllocation" FOR EACH ROW EXECUTE FUNCTION qa_fail_allocation()',
    );
    await assert.rejects(() =>
      imports.confirmAllocatedBank(school.id, owner.id, {
        rows: rollbackRows,
        previewToken: rollbackPreview.previewToken!,
        selections: [selection(rollbackA, 2, 10), selection(rollbackB, 2, 7)],
      }),
    );
    assert.equal(
      (await db.ledgerEntry.findUniqueOrThrow({ where: { id: rollbackA.id } }))
        .status,
      'PENDING',
    );
    assert.equal(
      await db.recordImportRow.count({
        where: { payloadHash: rollbackPreview.rows[0].payloadHash },
      }),
      0,
    );
    await db.$executeRawUnsafe(
      'DROP TRIGGER qa_allocation_failure ON "BankAllocation"',
    );
    ok(
      'a database failure rolls back every balance, receipt and source marker',
    );
    const protectedCharge = await charge(a.id, 'Protegido en línea', 30);
    await db.feeCheckout.create({
      data: {
        dojoId: school.id,
        entryId: protectedCharge.id,
        status: 'PENDING',
        amountCents: 30,
        feeCents: 1,
        testMode: false,
      },
    });
    const protectedRows = [
        { line: 2, date: today, reference: 'QA-PROTECTED', amountCents: 30 },
      ],
      protectedPreview = await imports.previewBank(school.id, owner.id, {
        rows: protectedRows,
      });
    await assert.rejects(
      () =>
        imports.confirmAllocatedBank(school.id, owner.id, {
          rows: protectedRows,
          previewToken: protectedPreview.previewToken!,
          selections: [selection(protectedCharge, 2, 30)],
        }),
      rejected(400),
    );
    ok(
      'online payment protection remains active for distributed bank payments',
    );
    const autoCharge = await db.ledgerEntry.create({
      data: {
        dojoId: school.id,
        studentId: a.id,
        period: today.slice(0, 7),
        createdById: owner.id,
        kind: 'INCOME',
        category: 'mensualidad',
        title: 'QA Automático',
        amountCents: 40,
        occurredOn: new Date(today),
      },
    });
    await db.feeMandate.create({
      data: {
        dojoId: school.id,
        studentId: a.id,
        payerId: parent.id,
        amountCents: 40,
        status: 'AUTHORIZED',
      },
    });
    const autoRows = [
        { line: 2, date: today, reference: 'QA-AUTOMATIC', amountCents: 40 },
      ],
      autoPreview = await imports.previewBank(school.id, owner.id, {
        rows: autoRows,
      });
    await assert.rejects(
      () =>
        imports.confirmAllocatedBank(school.id, owner.id, {
          rows: autoRows,
          previewToken: autoPreview.previewToken!,
          selections: [selection(autoCharge, 2, 40)],
        }),
      rejected(400),
    );
    ok(
      'active automatic collection cannot be bypassed through bank allocation',
    );
    const room = await resources.saveSpace(school.id, owner.id, {
        name: 'Tatami principal',
        capacity: 12,
      }),
      room2 = await resources.saveSpace(school.id, owner.id, {
        name: 'Tatami auxiliar',
        capacity: 12,
      });
    await assert.rejects(
      () =>
        resources.saveSpace(school.id, owner.id, { name: 'tatami principal' }),
      rejected(409),
    );
    ok('room names are unique within the school');
    const weekday = new Date(shift(1)).getUTCDay() || 7,
      date = shift(1),
      slot = await db.classSlot.create({
        data: {
          dojoId: school.id,
          name: 'Clase regular',
          weekday,
          startTime: '18:00',
          endTime: '19:00',
          rosterConfigured: true,
          studentIds: [a.id],
          capacity: 10,
        },
      });
    const slot2 = await db.classSlot.create({
      data: {
        dojoId: school.id,
        name: 'Otra clase',
        weekday,
        startTime: '18:30',
        endTime: '19:30',
      },
    });
    const plan = (extra: Record<string, unknown> = {}) => ({
      requestId: randomUUID(),
      title: 'Reserva QA',
      startDate: date,
      endDate: date,
      startTime: '18:00',
      endTime: '19:00',
      instructorId: owner.id,
      spaceId: room.id,
      replacement: false,
      note: 'Asignación pública QA',
      ...extra,
    });
    const regular = await resources.savePlan(school.id, owner.id, {
      ...plan(),
      slotId: slot.id,
    });
    ok(
      'class resource assignment saves and materializes public calendar information',
    );
    let changes = await calendarChanges(prisma, [school.id], date, date);
    assert.equal(changes[0].replacementName, null);
    assert.ok(changes[0].note.includes(owner.name!));
    assert.ok(changes[0].note.includes(room.name));
    ok(
      'regular teacher is displayed as responsible rather than as a substitute',
    );
    await assert.rejects(
      () =>
        resources.savePlan(school.id, owner.id, {
          ...plan({ instructorId: teacher.id }),
          slotId: slot2.id,
        }),
      rejected(409),
    );
    ok('overlapping room booking is rejected');
    await assert.rejects(
      () =>
        resources.savePlan(school.id, owner.id, {
          ...plan({ spaceId: room2.id }),
          slotId: slot2.id,
        }),
      rejected(409),
    );
    ok('overlapping instructor assignment is rejected across rooms');
    await assert.rejects(
      () =>
        resources.saveSpace(
          school.id,
          owner.id,
          { name: room.name, capacity: 5, expectedVersion: room.version },
          room.id,
        ),
      rejected(409),
    );
    assert.equal(
      (await db.trainingSpace.findUniqueOrThrow({ where: { id: room.id } }))
        .capacity,
      12,
    );
    ok('capacity reductions that invalidate a class roll back');
    const substitutePlan = await resources.savePlan(school.id, owner.id, {
      ...plan({
        instructorId: substitute.id,
        spaceId: null,
        replacement: true,
      }),
      slotId: slot.id,
    });
    changes = await calendarChanges(prisma, [school.id], date, date);
    assert.equal(changes[0].replacementName, substitute.name);
    assert.ok(changes[0].note.includes(room.name));
    ok('temporary replacement overrides the teacher and inherits the room');
    const announcement = await resources.announce(
      school.id,
      owner.id,
      substitutePlan.id,
      { expectedVersion: substitutePlan.version },
    );
    assert.equal(
      (
        await resources.announce(school.id, owner.id, substitutePlan.id, {
          expectedVersion: substitutePlan.version,
        })
      ).id,
      announcement.id,
    );
    const recipients = await db.announcementReceipt.findMany({
      where: { announcementId: announcement.id },
    });
    assert.deepEqual(
      recipients.map((r) => r.userId).sort(),
      [a.id, parent.id].sort(),
    );
    await assert.rejects(
      () =>
        resources.announce(school.id, teacher.id, substitutePlan.id, {
          expectedVersion: substitutePlan.version,
        }),
      rejected(403),
    );
    ok(
      'optional replacement notice targets only current class families and publishes once',
    );
    const otherClass = await resources.savePlan(school.id, owner.id, {
      ...plan({ spaceId: room2.id }),
      slotId: slot2.id,
    });
    await assert.rejects(
      () =>
        resources.withdraw(school.id, owner.id, substitutePlan.id, {
          expectedVersion: substitutePlan.version,
        }),
      rejected(409),
    );
    assert.equal(
      (
        await db.classResourcePlan.findUniqueOrThrow({
          where: { id: substitutePlan.id },
        })
      ).cancelledFrom,
      null,
    );
    ok(
      'withdrawing a substitute cannot silently double-book the regular teacher',
    );
    await resources.withdraw(school.id, owner.id, otherClass.id, {
      expectedVersion: otherClass.version,
    });
    const racing = await Promise.allSettled([
      resources.savePlan(
        school.id,
        owner.id,
        plan({
          startTime: '14:00',
          endTime: '15:00',
          instructorId: null,
          spaceId: room2.id,
        }),
      ),
      resources.savePlan(
        school.id,
        owner.id,
        plan({
          startTime: '14:00',
          endTime: '15:00',
          instructorId: null,
          spaceId: room2.id,
        }),
      ),
    ]);
    assert.equal(racing.filter((r) => r.status === 'fulfilled').length, 1);
    for (const r of racing)
      if (r.status === 'fulfilled')
        await resources.withdraw(school.id, owner.id, r.value.id, {
          expectedVersion: r.value.version,
        });
    ok(
      'concurrent room reservations serialize and only one overlapping write commits',
    );
    const adjacent = await resources.savePlan(
      school.id,
      owner.id,
      plan({ startTime: '19:00', endTime: '20:00', instructorId: teacher.id }),
    );
    ok('adjacent reservations are allowed');
    await assert.rejects(
      () =>
        schedule.update(school.id, slot.id, owner.id, {
          startTime: '18:30',
          endTime: '19:30',
        }),
      rejected(409),
    );
    assert.equal(
      (await db.classSlot.findUniqueOrThrow({ where: { id: slot.id } }))
        .startTime,
      '18:00',
    );
    ok(
      'later timetable edits are checked atomically against room reservations',
    );
    const event = await db.dojoEvent.create({
        data: {
          dojoId: school.id,
          title: 'Actividad vinculada',
          date: new Date(date),
          time: '20:00',
          createdById: owner.id,
        },
      }),
      eventPlan = await resources.savePlan(
        school.id,
        owner.id,
        plan({ eventId: event.id, startTime: '20:00', endTime: '21:00' }),
      );
    await assert.rejects(
      () => events.update(school.id, event.id, owner.id, { time: '18:30' }),
      rejected(409),
    );
    assert.equal(
      (await db.dojoEvent.findUniqueOrThrow({ where: { id: event.id } })).time,
      '20:00',
    );
    ok(
      'moving a published activity rechecks its reservation and rolls back conflicts',
    );
    const foreignSlot = await db.classSlot.create({
      data: {
        dojoId: other.id,
        name: 'Nombre privado ajeno',
        weekday,
        startTime: '19:00',
        endTime: '20:00',
      },
    });
    await assert.rejects(
      () =>
        resources.savePlan(
          other.id,
          outsider.id,
          plan({
            slotId: foreignSlot.id,
            spaceId: null,
            instructorId: teacher.id,
          }),
        ),
      (e) => rejected(409)(e) && !String(e).includes('Nombre privado'),
    );
    ok(
      'cross-school instructor conflicts do not reveal private activity names',
    );
    const vacations = new ClassVacationsService(
        prisma,
        authz,
        {} as SchoolOperationsService,
      ),
      vac = await vacations.create(school.id, owner.id, {
        startDate: date,
        endDate: date,
        note: 'Receso QA',
      });
    assert.equal(
      (await resourceSessions(prisma, school.id, date, date)).filter(
        (r) => r.slotId,
      ).length,
      0,
    );
    ok('school vacation releases regular class resources');
    const vacationBooking = await resources.savePlan(
      school.id,
      owner.id,
      plan({ instructorId: teacher.id }),
    );
    await assert.rejects(
      () =>
        vacations.withdraw(school.id, owner.id, vac.id, {
          expectedVersion: vac.version,
        }),
      rejected(409),
    );
    ok('withdrawing vacation cannot reinstate a class over an occupied room');
    await resources.withdraw(school.id, owner.id, vacationBooking.id, {
      expectedVersion: vacationBooking.version,
    });
    await vacations.withdraw(school.id, owner.id, vac.id, {
      expectedVersion: vac.version,
    });
    assert.equal(
      (await resourceSessions(prisma, school.id, date, date)).filter(
        (r) => r.slotId,
      ).length,
      1,
    );
    ok('class metadata is restored after vacation is withdrawn safely');
    const grade = await db.grade.create({
        data: { styleId: style.id, name: 'Grado QA', order: 1 },
      }),
      qid = randomUUID();
    await db.examTheoryQuestionnaire.create({
      data: {
        dojoId: school.id,
        gradeId: grade.id,
        version: 1,
        required: true,
        createdById: owner.id,
        content: {
          title: 'Teoría QA',
          minimumPercent: 70,
          maxAttempts: 2,
          daysToComplete: 7,
          randomizeQuestions: true,
          randomizeOptions: true,
          questionCount: 2,
          questions: Array.from({ length: 4 }, (_, i) => ({
            id: i === 0 ? qid : randomUUID(),
            text: 'Pregunta ' + i,
            options: ['Correcta', 'Otra'],
            correctIndex: 0,
          })),
        },
      },
    });
    const snapshot = await db.$transaction((tx) =>
      theoryForNewCall(tx, school.id, grade.id),
    );
    assert.ok(snapshot);
    assert.equal(snapshot.questions.length, 2);
    const call = await db.examCall.create({
        data: {
          dojoId: school.id,
          userId: a.id,
          calledById: owner.id,
          targetGradeId: grade.id,
          theoryRequired: true,
        },
      }),
      assignment = await db.examTheoryAssignment.create({
        data: { callId: call.id, dojoId: school.id, studentId: a.id, snapshot },
      });
    const answers = Object.fromEntries(
      snapshot.questions.map((q) => [q.id, q.correctIndex]),
    );
    await db.examTheoryAttempt.create({
      data: {
        assignmentId: assignment.id,
        number: 1,
        startedById: a.id,
        submittedById: a.id,
        submittedAt: new Date(),
        answers,
        score: 100,
        passed: true,
      },
    });
    const insights = await theory.insights(school.id, owner.id, today, today);
    assert.equal(insights.questions.length, 2);
    assert.ok(insights.questions.every((q) => q.correctPercent === 100));
    ok('reinforcement analysis grades the saved personalized option keys');
    assert.deepEqual(
      (
        await db.examTheoryAssignment.findUniqueOrThrow({
          where: { id: assignment.id },
        })
      ).snapshot,
      JSON.parse(JSON.stringify(snapshot)),
    );
    await assert.rejects(
      () => theory.insights(school.id, parent.id, today, today),
      rejected(403),
    );
    ok('stored variants remain stable and analysis stays teacher-only');
    await resources.withdraw(school.id, owner.id, substitutePlan.id, {
      expectedVersion: substitutePlan.version,
    });
    await resources.withdraw(school.id, owner.id, regular.id, {
      expectedVersion: regular.version,
    });
    changes = await calendarChanges(prisma, [school.id], date, date);
    assert.equal(changes.filter((e) => e.slotId === slot.id).length, 0);
    ok('withdrawn plans leave no stale teacher or room metadata');
    await resources.withdraw(school.id, owner.id, adjacent.id, {
      expectedVersion: adjacent.version,
    });
    await resources.withdraw(school.id, owner.id, eventPlan.id, {
      expectedVersion: eventPlan.version,
    });
    await db.$transaction((tx) => syncResourceCalendar(tx, school.id));
    console.log(
      `PASS ${checks} daily workflow PostgreSQL scenarios; no external transport used`,
    );
  } finally {
    await db?.$disconnect();
    if (created)
      await admin.$executeRawUnsafe(`DROP DATABASE "${name}" WITH (FORCE)`);
    await admin.$disconnect();
    console.log('QA daily database removed');
  }
}
main().catch((e: unknown) => {
  console.error(e);
  process.exitCode = 1;
});
