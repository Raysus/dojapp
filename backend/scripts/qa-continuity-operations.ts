/** Real PostgreSQL checks. Only disposable localhost QA databases are accepted.
 * All people, documents and consent rows below are nonbinding synthetic fixtures.
 * No mail, payment, push transport or application background worker is instantiated.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { PrismaClient, UserRole, DojoRole } from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthorizationService } from '../src/authorization/authorization.service';
import { PermissionsService } from '../src/authorization/permissions.service';
import { ManagementService } from '../src/school-management/management.service';
import { PlanningService } from '../src/school-management/planning.service';
import {
  StudentDocumentsService,
  preserveEnrollmentDocuments,
} from '../src/school-management/student-documents.service';
import { GroupChangesService } from '../src/school-management/group-changes.service';
import { CareService } from '../src/school-management/care.service';
import { FollowUpsService } from '../src/follow-ups/follow-ups.service';
import { ScheduleService } from '../src/schedule/schedule.service';
import {
  CONSENT_VERSIONS,
  REQUIRED_CONSENTS,
} from '../src/consents/consents.catalog';
import { nowInChile } from '../src/schedule/schedule.util';

async function main() {
  const original = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(
    ['localhost', '127.0.0.1', '[::1]'].includes(original.hostname),
    'QA requires localhost',
  );
  assert.ok(
    /\/(operations_qa|dojirapp_.*qa.*)$/.test(original.pathname),
    'QA requires a disposable QA database',
  );
  const name = `dojirapp_continuity_qa_${Date.now()}_${randomUUID().slice(0, 8)}`;
  const admin = new PrismaClient({ datasourceUrl: original.href });
  let db: PrismaClient | undefined,
    created = false,
    checks = 0;
  const ok = (description: string) => {
    checks++;
    console.log(`OK ${description}`);
  };
  const rejected = (error: any) => error?.getStatus?.() === 403;
  const conflict = (error: any) => error?.getStatus?.() === 409;
  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
    created = true;
    const url = new URL(original);
    url.pathname = `/${name}`;
    execFileSync(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
      { env: { ...process.env, DATABASE_URL: url.href }, stdio: 'pipe' },
    );
    db = new PrismaClient({ datasourceUrl: url.href });
    const prisma = db as unknown as PrismaService;
    const authz = new AuthorizationService(new PermissionsService(prisma));
    const management = new ManagementService(prisma, authz),
      planning = new PlanningService(prisma, authz, management);
    const documents = new StudentDocumentsService(prisma, {
      notifyDocumentRenewals: async () => {
        throw new Error('QA blocks all notifications');
      },
    } as never);
    const groups = new GroupChangesService(prisma),
      schedule = new ScheduleService(prisma, authz);
    const care = new CareService(
      prisma,
      authz,
      new FollowUpsService(prisma, authz, schedule),
    );
    const style = await db.style.create({
      data: { name: 'QA Continuity Style', art: 'Karate' },
    });
    const dojo = await db.dojo.create({
      data: { name: 'QA Continuity Dojo', styleId: style.id },
    });
    const makeUser = (role: UserRole, label: string, minor = false) =>
      db!.user.create({
        data: {
          name: `QA ${label}`,
          role,
          email: `${randomUUID()}@continuity.qa.invalid`,
          password: 'not-a-login',
          birthDate: new Date(minor ? '2016-01-01' : '1980-01-01'),
          accessMode: minor ? 'MANAGED' : 'INDEPENDENT',
        },
      });
    const teacher = await makeUser(UserRole.PROFESSOR, 'Profesor'),
      instructor = await makeUser(UserRole.PROFESSOR, 'Instructor'),
      guardian = await makeUser(UserRole.GUARDIAN, 'Apoderado'),
      stranger = await makeUser(UserRole.GUARDIAN, 'Otra familia');
    const kids = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        makeUser(UserRole.STUDENT, `Alumno ${i + 1}`, true),
      ),
    );
    await db.dojoMembership.createMany({
      data: [
        { dojoId: dojo.id, userId: teacher.id, role: DojoRole.PROFESSOR },
        { dojoId: dojo.id, userId: instructor.id, role: DojoRole.INSTRUCTOR },
        ...kids.map((k) => ({
          dojoId: dojo.id,
          userId: k.id,
          role: DojoRole.STUDENT,
        })),
      ],
    });
    const links = await Promise.all(
      kids.map((k) =>
        db!.guardianLink.create({
          data: {
            dojoId: dojo.id,
            studentId: k.id,
            guardianId: guardian.id,
            createdById: teacher.id,
          },
        }),
      ),
    );
    ok(
      'isolated migrated database and entirely synthetic school/family fixtures',
    );

    await db.budgetLine.createMany({
      data: [
        {
          dojoId: dojo.id,
          month: '2026-09',
          kind: 'INCOME',
          category: 'mensualidad',
          plannedCents: 100000,
          note: 'QA original income',
        },
        {
          dojoId: dojo.id,
          month: '2026-09',
          kind: 'EXPENSE',
          category: 'arriendo',
          plannedCents: 40000,
          note: 'QA original expense',
        },
        {
          dojoId: dojo.id,
          month: '2026-10',
          kind: 'INCOME',
          category: 'mensualidad',
          plannedCents: 120000,
          note: 'QA existing target value',
        },
      ],
    });
    const copies = await Promise.all(
      Array.from({ length: 4 }, () =>
        planning.copy(dojo.id, teacher.id, {
          sourceMonth: '2026-09',
          targetMonth: '2026-10',
        }),
      ),
    );
    assert.equal(
      copies.reduce((n, r) => n + r.copied, 0),
      1,
    );
    const copied = await db.budgetLine.findMany({
      where: { dojoId: dojo.id, month: '2026-10' },
    });
    assert.equal(copied.length, 2);
    assert.equal(copied.find((r) => r.kind === 'INCOME')!.plannedCents, 120000);
    await assert.rejects(
      () =>
        planning.copy(dojo.id, instructor.id, {
          sourceMonth: '2026-09',
          targetMonth: '2026-11',
        }),
      rejected,
    );
    ok(
      'four concurrent budget copies are idempotent and preserve manually configured target values and professor-only edits',
    );

    await db.attendance.createMany({
      data: [
        ['2026-09-01', true],
        ['2026-09-15', false],
        ['2026-09-30', true],
        ['2026-10-01', true],
      ].map(([date, present]) => ({
        dojoId: dojo.id,
        userId: kids[0].id,
        takenById: teacher.id,
        date: new Date(date as string),
        slotId: '',
        present: present as boolean,
      })),
    });
    await db.ledgerEntry.createMany({
      data: [
        {
          dojoId: dojo.id,
          createdById: teacher.id,
          kind: 'INCOME',
          category: 'mensualidad',
          title: 'QA income on first day',
          amountCents: 1000,
          status: 'PAID',
          occurredOn: new Date('2026-09-01'),
        },
        {
          dojoId: dojo.id,
          createdById: teacher.id,
          kind: 'EXPENSE',
          category: 'arriendo',
          title: 'QA expense on last day',
          amountCents: 500,
          status: 'PAID',
          occurredOn: new Date('2026-09-30'),
        },
      ],
    });
    const branches = await planning.branches(teacher.id, '2026-09');
    assert.equal(branches.recorded, 3);
    assert.equal(branches.present, 2);
    assert.equal(branches.rows[0].income, 1000);
    assert.equal(branches.rows[0].expense, 500);
    const budget = await management.budgets(dojo.id, teacher.id, '2026-09');
    assert.equal(
      budget.items.find((r) => r.category === 'mensualidad')!.actual,
      1000,
    );
    assert.equal(
      (await planning.branches(stranger.id, '2026-09')).rows.length,
      0,
    );
    ok(
      'real SQL includes first/last month days, excludes next month, and scopes financial comparison to owned schools',
    );

    const requirement = await db.enrollmentRequirement.create({
      data: {
        dojoId: dojo.id,
        title: 'QA Certificado sintético',
        required: true,
        expiryRequired: true,
        forStudents: true,
      },
    });
    const pdf = Buffer.from(
      '%PDF-1.7\n% Synthetic QA fixture, not a real personal document\n%%EOF',
    );
    const file = {
      buffer: pdf,
      size: pdf.length,
      originalname: 'QA-certificado.pdf',
    };
    const input = { requirementId: requirement.id, validUntil: '2099-12-31' };
    const uploaded = await Promise.allSettled([
      documents.upload(dojo.id, kids[0].id, guardian.id, input, file),
      documents.upload(dojo.id, kids[0].id, guardian.id, input, file),
    ]);
    assert.equal(uploaded.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(uploaded.filter((r) => r.status === 'rejected').length, 1);
    const first = (
      uploaded.find(
        (r) => r.status === 'fulfilled',
      ) as PromiseFulfilledResult<any>
    ).value;
    assert.equal(
      await db.studentDocument.count({
        where: { dojoId: dojo.id, studentId: kids[0].id, status: 'PENDING' },
      }),
      1,
    );
    await assert.rejects(
      () => documents.download(dojo.id, kids[0].id, stranger.id, first.id),
      rejected,
    );
    await assert.rejects(
      () => documents.list(dojo.id, kids[0].id, instructor.id, true),
      rejected,
    );
    const childList = await documents.list(dojo.id, kids[0].id, kids[0].id);
    assert.equal(childList.canUpload, false);
    assert.ok(!('bytes' in childList.files[0]));
    await assert.rejects(
      () => documents.upload(dojo.id, kids[0].id, kids[0].id, input, file),
      rejected,
    );
    assert.deepEqual(
      Buffer.from(
        (await documents.download(dojo.id, kids[0].id, guardian.id, first.id))
          .bytes,
      ),
      pdf,
    );
    await db.guardianLink.delete({ where: { id: links[0].id } });
    await assert.rejects(
      () => documents.download(dojo.id, kids[0].id, guardian.id, first.id),
      rejected,
    );
    await db.guardianLink.create({
      data: {
        dojoId: dojo.id,
        studentId: kids[0].id,
        guardianId: guardian.id,
        createdById: teacher.id,
      },
    });
    ok(
      'concurrent document upload keeps one pending version; real permissions deny other families, instructors and minor uploads and revalidate links',
    );

    await documents.review(dojo.id, kids[0].id, teacher.id, first.id, {
      status: 'REUPLOAD',
      note: 'QA solicitar otro archivo sintético',
      expectedUpdatedAt: first.updatedAt.toISOString(),
    });
    const second = await documents.upload(
      dojo.id,
      kids[0].id,
      guardian.id,
      input,
      file,
    );
    let listed = await documents.list(dojo.id, kids[0].id, guardian.id);
    assert.equal(listed.requirements[0].correction, false);
    assert.equal(listed.requirements[0].state, 'PENDING');
    await documents.review(dojo.id, kids[0].id, teacher.id, second.id, {
      status: 'ACCEPTED',
      note: 'QA versión sintética aceptada',
      expectedUpdatedAt: second.updatedAt.toISOString(),
    });
    listed = await documents.list(dojo.id, kids[0].id, guardian.id);
    assert.equal(listed.requirements[0].state, 'CURRENT');
    assert.equal(listed.requirements[0].correction, false);
    const third = await documents.upload(
      dojo.id,
      kids[0].id,
      guardian.id,
      input,
      file,
    );
    listed = await documents.list(dojo.id, kids[0].id, guardian.id);
    assert.equal(listed.requirements[0].state, 'CURRENT');
    assert.equal(listed.requirements[0].pending, true);
    await documents.withdraw(dojo.id, kids[0].id, guardian.id, third.id);
    await assert.rejects(
      () => documents.download(dojo.id, kids[0].id, guardian.id, third.id),
      (e: any) => e.getStatus?.() === 404,
    );
    assert.equal(await db.consentRecord.count(), 0);
    ok(
      'rejected/pending/accepted document versions resolve correctly without invalidating current documents or changing consent records',
    );

    const enrollment = await db.enrollmentRequest.create({
      data: {
        dojoId: dojo.id,
        studentName: 'QA enrollment fixture',
        studentRut: 'QA-NOT-REAL',
        birthDate: new Date('2016-01-01'),
        accessMode: 'MANAGED',
        contactName: 'QA adult fixture',
        contactEmail: 'qa@enrollment.invalid',
        contactPhone: 'QA not a phone',
        forChild: true,
        emergencyName: 'QA nonbinding',
        emergencyPhone: 'QA not a phone',
        decisions: [],
        status: 'APPROVED',
        studentId: kids[1].id,
      },
    });
    const originalDocument = await db.enrollmentDocument.create({
      data: {
        enrollmentId: enrollment.id,
        requirementId: requirement.id,
        name: 'QA preserved.pdf',
        mime: 'application/pdf',
        size: pdf.length,
        bytes: pdf,
        validUntil: new Date('2099-12-31'),
        status: 'ACCEPTED',
      },
    });
    await db.$transaction(async (tx) => {
      await preserveEnrollmentDocuments(tx, enrollment.id, dojo.id, kids[1].id);
      await preserveEnrollmentDocuments(tx, enrollment.id, dojo.id, kids[1].id);
    });
    assert.equal(
      await db.studentDocument.count({
        where: { originEnrollmentDocumentId: originalDocument.id },
      }),
      1,
    );
    await db.enrollmentRequest.delete({ where: { id: enrollment.id } });
    const kept = await db.studentDocument.findUniqueOrThrow({
      where: { originEnrollmentDocumentId: originalDocument.id },
    });
    assert.deepEqual(Buffer.from(kept.bytes), pdf);
    ok(
      'accepted enrollment files are preserved idempotently and survive removal of the old enrollment request',
    );

    const day = new Date(`${nowInChile().date}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + 1);
    const tomorrow = day.toISOString().slice(0, 10);
    const caseInput = {
      status: 'OPEN',
      ownerId: teacher.id,
      nextContactDate: tomorrow,
      actionNote: 'QA acción de seguimiento sin contacto real',
    };
    await care.save(dojo.id, teacher.id, kids[0].id, caseInput);
    assert.equal(await db.studentFollowUp.count(), 0);
    const currentCase = await db.careCase.findUniqueOrThrow({
      where: { dojoId_studentId: { dojoId: dojo.id, studentId: kids[0].id } },
    });
    const edits = await Promise.allSettled([
      care.save(dojo.id, teacher.id, kids[0].id, {
        ...caseInput,
        actionNote: 'QA primera edición concurrente',
        expectedUpdatedAt: currentCase.updatedAt.toISOString(),
      }),
      care.save(dojo.id, teacher.id, kids[0].id, {
        ...caseInput,
        actionNote: 'QA segunda edición concurrente',
        expectedUpdatedAt: currentCase.updatedAt.toISOString(),
      }),
    ]);
    assert.equal(edits.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(edits.filter((r) => r.status === 'rejected').length, 1);
    ok(
      'real row locks preserve optimistic follow-up edits and scheduling never fabricates contact history',
    );

    // Nonbinding synthetic records exist only in this throwaway database, for testing the participation guard.
    await db.consentRecord.createMany({
      data: kids.flatMap((k) =>
        REQUIRED_CONSENTS.map((kind) => ({
          dojoId: dojo.id,
          userId: k.id,
          kind,
          granted: true,
          version: CONSENT_VERSIONS[kind],
          source: 'QA_SYNTHETIC',
          recordedById: teacher.id,
          signerName: 'QA fixture with no legal validity',
          note: 'Disposable automated simulation; no human authorization',
          textSnapshot: 'Synthetic fixture, not a consent',
        })),
      ),
    });
    const source = await db.classSlot.create({
      data: {
        dojoId: dojo.id,
        name: 'QA source roster',
        weekday: 1,
        startTime: '17:00',
        rosterConfigured: true,
        studentIds: [kids[0].id, kids[1].id],
        capacity: 2,
      },
    });
    const target = await db.classSlot.create({
      data: {
        dojoId: dojo.id,
        name: 'QA one final seat',
        weekday: 2,
        startTime: '18:00',
        rosterConfigured: true,
        studentIds: [],
        capacity: 1,
      },
    });
    const changes = await Promise.all(
      kids
        .slice(0, 2)
        .map((k) =>
          groups.request(dojo.id, k.id, guardian.id, {
            fromSlotId: source.id,
            toSlotId: target.id,
            reason: 'QA solicitud familiar sintética',
          }),
        ),
    );
    const rows = await db.groupChangeRequest.findMany({
      where: { id: { in: changes.map((c) => c.id) } },
    });
    const approved = await Promise.allSettled(
      rows.map((r) =>
        groups.review(dojo.id, teacher.id, r.id, {
          status: 'APPROVED',
          note: 'QA revisión simultánea de cupo',
          expectedUpdatedAt: r.updatedAt.toISOString(),
        }),
      ),
    );
    assert.equal(approved.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(approved.filter((r) => r.status === 'rejected').length, 1);
    assert.equal(
      (await db.classSlot.findUniqueOrThrow({ where: { id: target.id } }))
        .studentIds.length,
      1,
    );
    assert.equal(
      await db.groupChangeRequest.count({
        where: { dojoId: dojo.id, status: 'PENDING' },
      }),
      1,
    );
    ok(
      'two real simultaneous approvals compete safely for the last group seat; one stays pending',
    );

    const reservedSource = await db.classSlot.create({
      data: {
        dojoId: dojo.id,
        name: 'QA source retaining recovery',
        weekday: 2,
        startTime: '19:00',
        rosterConfigured: true,
        studentIds: [kids[2].id],
        waitlistStudentIds: [kids[3].id],
        capacity: 1,
      },
    });
    const reservedTarget = await db.classSlot.create({
      data: {
        dojoId: dojo.id,
        name: 'QA target reserved seats',
        weekday: 2,
        startTime: '20:00',
        rosterConfigured: true,
        studentIds: [],
        capacity: 2,
      },
    });
    await db.absenceNotice.createMany({
      data: [
        {
          dojoId: dojo.id,
          studentId: kids[2].id,
          date: new Date('2099-10-01'),
          reason: 'QA existing recovery in original class',
          status: 'JUSTIFIED',
          makeupSlotId: reservedSource.id,
          makeupDate: new Date('2099-10-20'),
          makeupStatus: 'CONFIRMED',
        },
        {
          dojoId: dojo.id,
          studentId: kids[4].id,
          date: new Date('2099-10-02'),
          reason: 'QA occupied recovery seat',
          status: 'JUSTIFIED',
          makeupSlotId: reservedTarget.id,
          makeupDate: new Date('2099-10-20'),
          makeupStatus: 'CONFIRMED',
        },
      ],
    });
    const trial = await db.enrollmentRequest.create({
      data: {
        dojoId: dojo.id,
        studentName: 'QA trial fixture',
        studentRut: 'QA-NOT-REAL-TRIAL',
        birthDate: new Date('2016-01-01'),
        accessMode: 'MANAGED',
        contactName: 'QA synthetic adult',
        contactEmail: 'qa@trial.invalid',
        contactPhone: 'QA not a phone',
        forChild: true,
        emergencyName: 'QA synthetic',
        emergencyPhone: 'QA not a phone',
        decisions: [],
        status: 'PENDING_REVIEW',
        verifiedAt: new Date(),
        trialSlotId: reservedTarget.id,
        trialReservedAt: new Date(),
        trialDate: new Date('2099-10-20'),
      },
    });
    const reservedRequest = await groups.request(
      dojo.id,
      kids[2].id,
      guardian.id,
      {
        fromSlotId: reservedSource.id,
        toSlotId: reservedTarget.id,
        reason: 'QA cambio con reservas existentes',
      },
    );
    const pending = await db.groupChangeRequest.findUniqueOrThrow({
        where: { id: reservedRequest.id },
      }),
      review = {
        status: 'APPROVED',
        note: 'QA respeta pruebas y recuperaciones',
        expectedUpdatedAt: pending.updatedAt.toISOString(),
      };
    await assert.rejects(
      () => groups.review(dojo.id, teacher.id, pending.id, review),
      conflict,
    );
    assert.deepEqual(
      (
        await db.classSlot.findUniqueOrThrow({
          where: { id: reservedSource.id },
        })
      ).studentIds,
      [kids[2].id],
    );
    await db.enrollmentRequest.update({
      where: { id: trial.id },
      data: { status: 'REJECTED' },
    });
    await groups.review(dojo.id, teacher.id, pending.id, review);
    const afterSource = await db.classSlot.findUniqueOrThrow({
      where: { id: reservedSource.id },
    });
    assert.equal(afterSource.studentIds.length, 0);
    assert.deepEqual(afterSource.waitlistStudentIds, [kids[3].id]);
    assert.deepEqual(
      (
        await db.classSlot.findUniqueOrThrow({
          where: { id: reservedTarget.id },
        })
      ).studentIds,
      [kids[2].id],
    );
    ok(
      'real SQL preserves verified trial/recovery reservations and does not promote a source waiting pupil into a reserved seat',
    );

    const guardedSource = await db.classSlot.create({
      data: {
        dojoId: dojo.id,
        name: 'QA source authorization',
        weekday: 3,
        startTime: '17:00',
        rosterConfigured: true,
        studentIds: [kids[5].id],
        capacity: 1,
      },
    });
    const guardedTarget = await db.classSlot.create({
      data: {
        dojoId: dojo.id,
        name: 'QA target authorization',
        weekday: 4,
        startTime: '17:00',
        rosterConfigured: true,
        studentIds: [],
        capacity: 1,
      },
    });
    const guarded = await groups.request(dojo.id, kids[5].id, guardian.id, {
      fromSlotId: guardedSource.id,
      toSlotId: guardedTarget.id,
      reason: 'QA autorización luego retirada',
    });
    const guardedRow = await db.groupChangeRequest.findUniqueOrThrow({
      where: { id: guarded.id },
    });
    await db.guardianLink.delete({ where: { id: links[5].id } });
    await assert.rejects(
      () =>
        groups.review(dojo.id, teacher.id, guarded.id, {
          status: 'APPROVED',
          note: 'QA debe rechazar vínculo retirado',
          expectedUpdatedAt: guardedRow.updatedAt.toISOString(),
        }),
      rejected,
    );
    assert.equal(
      (
        await db.classSlot.findUniqueOrThrow({
          where: { id: guardedTarget.id },
        })
      ).studentIds.length,
      0,
    );
    ok(
      'real SQL revalidates the current guardian before an old group-change request can be approved',
    );
    console.log(
      `PASS ${checks} continuity integration scenarios; no external messages/payments or existing fixtures touched`,
    );
  } finally {
    await db?.$disconnect();
    if (created)
      await admin.$executeRawUnsafe(`DROP DATABASE "${name}" WITH (FORCE)`);
    await admin.$disconnect();
    console.log('QA continuity database removed');
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
