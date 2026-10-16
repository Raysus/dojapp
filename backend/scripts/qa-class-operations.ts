import {
  CONSENT_KINDS,
  CONSENT_VERSIONS,
  consentText,
} from '../src/consents/consents.catalog';
/** Real PostgreSQL concurrency checks in a disposable local database. Never uses production hosts. */
import 'dotenv/config'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { PrismaClient, DojoRole, UserRole } from '@prisma/client'
import { AuthorizationService } from '../src/authorization/authorization.service'
import { PermissionsService } from '../src/authorization/permissions.service'
import { PrismaService } from '../src/prisma/prisma.service'
import { ClassRequestsService } from '../src/attendance/class-requests.service'
import { MakeupPromotionService } from '../src/attendance/makeup-promotion.service'
import { ClassClosureService } from '../src/attendance/class-closure.service'
import { ScheduleService } from '../src/schedule/schedule.service'

async function main() {
  const original = new URL(process.env.DATABASE_URL ?? '')
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(original.hostname), 'QA only accepts a local PostgreSQL host')
  const database = `dojirapp_ops_qa_${Date.now()}_${randomUUID().slice(0, 8)}`
  const admin = new PrismaClient({ datasourceUrl: original.href })
  let db: PrismaClient | undefined
  let created = false
  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${database}"`);
    created = true;
    const url = new URL(original);
    url.pathname = `/${database}`;
    execFileSync(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
      { env: { ...process.env, DATABASE_URL: url.href }, stdio: 'pipe' },
    );
    console.log('OK all migrations applied to an isolated PostgreSQL database');
    db = new PrismaClient({ datasourceUrl: url.href });
    const prisma = db as unknown as PrismaService;
    const authz = new AuthorizationService(new PermissionsService(prisma));
    const requests = new ClassRequestsService(prisma, authz);
    const schedule = new ScheduleService(prisma, authz);
    const style = await db.style.create({
      data: { name: 'QA Style', art: 'Karate' },
    });
    const dojo = await db.dojo.create({
      data: { name: 'QA Dojo', styleId: style.id },
    });
    const professor = await db.user.create({
      data: {
        email: 'prof@qa.invalid',
        name: 'Profesor QA',
        password: 'not-a-login',
        role: UserRole.PROFESSOR,
      },
    });
    const students = await Promise.all(
      [1, 2, 3, 4].map((i) =>
        db!.user.create({
          data: {
            email: `student${i}@qa.invalid`,
            name: `Alumno QA ${i}`,
            password: 'not-a-login',
            role: UserRole.STUDENT,
          },
        }),
      ),
    );
    await db.dojoMembership.createMany({
      data: [
        { dojoId: dojo.id, userId: professor.id, role: DojoRole.PROFESSOR },
        ...students.map((student) => ({
          dojoId: dojo.id,
          userId: student.id,
          role: DojoRole.STUDENT,
        })),
      ],
    });
    await db.consentRecord.createMany({
      data: students.flatMap((student) =>
        CONSENT_KINDS.map((kind) => ({
          userId: student.id,
          dojoId: dojo.id,
          kind,
          granted: true,
          version: CONSENT_VERSIONS[kind],
          source: 'SELF',
          recordedById: student.id,
          textSnapshot: consentText(kind),
        })),
      ),
    });
    const slot = await schedule.create(dojo.id, professor.id, {
      weekday: 2,
      name: 'Recuperaciones QA',
      startTime: '18:00',
      endTime: '19:00',
      capacity: 1,
    });
    const input = {
      date: '2099-10-03',
      reason: 'Aviso QA',
      clientRequestId: randomUUID(),
    };
    const retried = await Promise.all([
      requests.create(dojo.id, students[0].id, input),
      requests.create(dojo.id, students[0].id, input),
    ]);
    assert.equal(retried[0].id, retried[1].id);
    assert.equal(await db.classRequestSubmission.count(), 1);
    assert.equal(await db.absenceNotice.count(), 1);
    console.log(
      'OK simultaneous lost-response retries create one notice and one receipt',
    );
    await requests.cancel(dojo.id, retried[0].id, students[0].id);
    assert.equal(
      (await requests.create(dojo.id, students[0].id, input)).status,
      'CANCELLED',
    );
    await assert.rejects(() =>
      requests.create(dojo.id, students[0].id, {
        ...input,
        reason: 'Changed payload',
      }),
    );
    console.log(
      'OK replay cannot reopen a cancellation or change an accepted payload',
    );
    const notices = await Promise.all(
      students.map((student) =>
        requests.create(dojo.id, student.id, {
          date: '2099-10-01',
          reason: 'Ausencia QA',
          makeupDate: '2099-10-20',
          makeupSlotId: slot.id,
          clientRequestId: randomUUID(),
        }),
      ),
    );
    assert.equal(
      (
        await requests.review(dojo.id, notices[0].id, professor.id, {
          status: 'JUSTIFIED',
        })
      ).makeupStatus,
      'CONFIRMED',
    );
    assert.equal(
      (
        await requests.review(dojo.id, notices[1].id, professor.id, {
          status: 'JUSTIFIED',
        })
      ).makeupStatus,
      'WAITLISTED',
    );
    await Promise.all([
      requests.cancel(dojo.id, notices[0].id, students[0].id),
      requests.review(dojo.id, notices[2].id, professor.id, {
        status: 'JUSTIFIED',
      }),
    ]);
    assert.equal(
      (
        await db.absenceNotice.findUniqueOrThrow({
          where: { id: notices[1].id },
        })
      ).makeupStatus,
      'CONFIRMED',
    );
    assert.equal(
      (
        await db.absenceNotice.findUniqueOrThrow({
          where: { id: notices[2].id },
        })
      ).makeupStatus,
      'WAITLISTED',
    );
    assert.equal(
      await db.absenceNotice.count({
        where: { makeupSlotId: slot.id, makeupStatus: 'CONFIRMED' },
      }),
      1,
    );
    console.log(
      'OK concurrent cancellation and review respect FIFO without overbooking or deadlock',
    );
    await schedule.update(dojo.id, slot.id, professor.id, { capacity: 2 });
    assert.equal(
      (
        await db.absenceNotice.findUniqueOrThrow({
          where: { id: notices[2].id },
        })
      ).makeupStatus,
      'CONFIRMED',
    );
    await assert.rejects(() =>
      schedule.update(dojo.id, slot.id, professor.id, { capacity: 1 }),
    );
    console.log(
      'OK capacity increases promote waiting students and unsafe reductions are rejected',
    );
    await requests.review(dojo.id, notices[3].id, professor.id, {
      status: 'JUSTIFIED',
    });
    await db.classSlot.update({
      where: { id: slot.id },
      data: { capacity: 3 },
    });
    await new MakeupPromotionService(prisma).sweep();
    assert.equal(
      (
        await db.absenceNotice.findUniqueOrThrow({
          where: { id: notices[3].id },
        })
      ).makeupStatus,
      'CONFIRMED',
    );
    assert.ok(
      await db.auditEvent.findFirst({
        where: { action: 'MAKEUP_PROMOTED', actorId: null },
      }),
    );
    assert.equal(await db.attendance.count(), 0);
    console.log('OK periodic promotion is audited and never marks attendance');
    await assert.rejects(() =>
      requests.mine(dojo.id, students[3].id, students[0].id),
    );
    await assert.rejects(() =>
      requests.review(dojo.id, notices[3].id, students[0].id, {
        status: 'JUSTIFIED',
      }),
    );
    console.log(
      'OK real membership checks reject unrelated students and non-staff reviewers',
    );
    const notifications = await db.makeupNotification.findMany();
    assert.ok(notifications.some((event) => event.state === 'CONFIRMED'));
    assert.ok(notifications.some((event) => event.state === 'WAITLISTED'));
    assert.ok(notifications.some((event) => event.state === 'CANCELLED'));
    for (const notice of await db.absenceNotice.findMany()) {
      assert.equal(notifications.filter(event => event.noticeId === notice.id).length, notice.makeupNoticeVersion)
    }
    console.log('OK durable makeup events track manual and automatic changes without attendance mutations')
    const closures = new ClassClosureService(prisma, authz)
    const closureInput = { date: '2026-09-29', slotId: '', worked: 'Kihon QA', nextClass: 'Kata QA', notes: '', requestId: randomUUID(), expectedVersion: null }
    await assert.rejects(() => closures.save(dojo.id, professor.id, closureInput))
    await db.attendance.createMany({ data: students.map((student, i) => ({ dojoId: dojo.id, userId: student.id, takenById: professor.id, date: new Date(closureInput.date), slotId: '', present: i < 2, late: i === 1 })) })
    const closed = await Promise.all([closures.save(dojo.id, professor.id, closureInput), closures.save(dojo.id, professor.id, closureInput)])
    assert.equal(closed[0].id, closed[1].id)
    assert.equal(closed[0].version, 1)
    assert.deepEqual(closed[0].summary, { total: 4, present: 2, late: 1, absent: 2, justifiedAbsent: 0, makeupExpected: 0, makeupPresent: 0 })
    assert.equal(await db.auditEvent.count({ where: { action: 'CLASS_CLOSED' } }), 1)
    await assert.rejects(() => closures.save(dojo.id, professor.id, { ...closureInput, worked: 'Changed payload' }))
    await assert.rejects(() => closures.save(dojo.id, professor.id, { ...closureInput, requestId: randomUUID() }))
    const revised = await closures.save(dojo.id, professor.id, { ...closureInput, worked: 'Kihon revisado QA', expectedVersion: 1, requestId: randomUUID() })
    assert.equal(revised.version, 2)
    assert.equal(await db.auditEvent.count({ where: { action: 'CLASS_CLOSURE_REVISED' } }), 1)
    const following = await closures.get(dojo.id, professor.id, '2026-09-30')
    assert.equal(following.previous?.nextClass, 'Kata QA')
    assert.equal((await db.attendance.count()), 4)
    await assert.rejects(() => closures.save(dojo.id, students[0].id, closureInput))
    await assert.rejects(() => closures.get(dojo.id, students[0].id, closureInput.date))
    await assert.rejects(() => closures.save(dojo.id, professor.id, { ...closureInput, date: '2026-02-30' }))
    await assert.rejects(() => closures.save(dojo.id, professor.id, { ...closureInput, date: '2099-10-20' }))
    console.log('OK class closure receipts, concurrent retries, snapshots, revisions, history and real permissions')

  } finally {
    await db?.$disconnect()
    if (created) await admin.$executeRawUnsafe(`DROP DATABASE "${database}" WITH (FORCE)`)
    await admin.$disconnect()
    console.log('QA database removed; application data untouched')
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
