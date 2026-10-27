/** Disposable PostgreSQL QA. No application module, HTTP listener or external transport is started. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient, UserRole, TournamentMatch } from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthorizationService } from '../src/authorization/authorization.service';
import { PermissionsService } from '../src/authorization/permissions.service';
import { RecordImportsService } from '../src/record-imports/record-imports.service';
import { SchoolFunctionsService } from '../src/school-functions/school-functions.service';
import {
  assertFunctionAccess,
  assertReportAccess,
  FUNCTION_AGREEMENT_VERSION,
} from '../src/school-functions/function-access';
import { StudentContinuityService } from '../src/school-records/student-continuity.service';
import { SchoolReportsService } from '../src/school-records/school-reports.service';
import { TournamentsService } from '../src/tournaments/tournaments.service';
import { TournamentDeskService } from '../src/tournaments/tournament-desk.service';
import { nowInChile } from '../src/schedule/schedule.util';

const rejected = (status: number) => (error: unknown) =>
  error instanceof HttpException && error.getStatus() === status;
async function main() {
  const original = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(
    ['localhost', '127.0.0.1', '[::1]'].includes(original.hostname),
    'QA requires loopback',
  );
  assert.equal(
    original.pathname,
    '/operations_qa',
    'QA requires the isolated operations_qa base',
  );
  const name = `dojirapp_expansion_qa_${Date.now()}_${randomUUID().slice(0, 8)}`;
  const admin = new PrismaClient({ datasourceUrl: original.href });
  let db: PrismaClient | undefined,
    created = false,
    checks = 0;
  const ok = (description: string) => {
    checks++;
    console.log(`OK ${description}`);
  };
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
    const imports = new RecordImportsService(
      prisma,
      authz,
      new ConfigService({ JWT_SECRET: 'isolated-qa-preview-signing-only' }),
    );
    const tournaments = new TournamentsService(prisma, authz);
    const functions = new SchoolFunctionsService(prisma, authz, tournaments);
    const desk = new TournamentDeskService(prisma, authz);
    const continuity = new StudentContinuityService(prisma, authz);
    const reports = new SchoolReportsService(prisma);
    const today = nowInChile().date;
    const shift = (offset: number) =>
      new Date(Date.parse(today) + offset * 86400000)
        .toISOString()
        .slice(0, 10);
    const makeUser = (role: UserRole, label: string) =>
      db!.user.create({
        data: {
          role,
          name: `QA ${label}`,
          email: `${randomUUID()}@expansion.qa.invalid`,
          password: 'not-a-login',
          birthDate: new Date('1990-01-01'),
          accessMode: 'INDEPENDENT',
          emailVerifiedAt: new Date(),
          processorAgreementAcceptedAt: new Date(),
          processorAgreementVersion: FUNCTION_AGREEMENT_VERSION,
        },
      });
    const [
      owner,
      outsider,
      student,
      otherStudent,
      coordinator,
      auditor,
      judge,
    ] = await Promise.all([
      makeUser('PROFESSOR', 'Responsable'),
      makeUser('PROFESSOR', 'Otra escuela'),
      makeUser('STUDENT', 'Alumno'),
      makeUser('STUDENT', 'Otro alumno'),
      makeUser('GUARDIAN', 'Coordinador'),
      makeUser('STUDENT', 'Auditor'),
      makeUser('GUARDIAN', 'Juez'),
    ]);
    const style = await db.style.create({
      data: { name: 'Expansion QA Karate', art: 'Karate' },
    });
    const school = await db.dojo.create({
      data: { name: 'Expansion QA school', styleId: style.id },
    });
    const foreign = await db.dojo.create({
      data: { name: 'Other QA school', styleId: style.id },
    });
    await db.dojoMembership.createMany({
      data: [
        {
          dojoId: school.id,
          userId: owner.id,
          role: 'PROFESSOR',
          createdAt: new Date(shift(-100)),
        },
        { dojoId: foreign.id, userId: outsider.id, role: 'PROFESSOR' },
        ...[student, otherStudent, auditor].map((person) => ({
          dojoId: school.id,
          userId: person.id,
          role: 'STUDENT' as const,
          createdAt: new Date(shift(-100)),
        })),
      ],
    });
    await assert.rejects(
      () =>
        imports.previewHistory(school.id, outsider.id, {
          kind: 'ATTENDANCE',
          rows: [
            { line: 2, email: student.email, date: shift(-10), present: true },
          ],
        }),
      rejected(403),
    );
    ok('history import rejects an unrelated professor');
    const source = [
      { line: 2, email: student.email, date: shift(-10), present: true },
    ];
    const preview = await imports.previewHistory(school.id, owner.id, {
      kind: 'ATTENDANCE',
      rows: source,
    });
    assert.equal(preview.readyCount, 1);
    assert.equal(
      await db.attendance.count({ where: { dojoId: school.id } }),
      0,
    );
    ok('preview reads without writing attendance');
    const confirmation = {
      kind: 'ATTENDANCE' as const,
      rows: source,
      previewToken: preview.previewToken!,
    };
    const saved = await imports.confirmHistory(
      school.id,
      owner.id,
      confirmation,
    );
    assert.equal(saved.count, 1);
    ok('reviewed history is persisted in PostgreSQL');
    await imports.confirmHistory(school.id, owner.id, confirmation);
    assert.equal(
      await db.attendance.count({
        where: { dojoId: school.id, userId: student.id },
      }),
      1,
    );
    ok('history confirmation retry does not duplicate attendance');
    const changed = await imports.previewHistory(school.id, owner.id, {
      kind: 'ATTENDANCE',
      rows: [{ ...source[0], present: false }],
    });
    assert.equal(changed.errorCount, 1);
    ok('a changed historical row cannot overwrite an imported attendance');
    const future = await imports.previewHistory(school.id, owner.id, {
      kind: 'ATTENDANCE',
      rows: [{ ...source[0], date: shift(1) }],
    });
    assert.equal(future.errorCount, 1);
    ok('future attendance is rejected');
    const paymentRows = [
      {
        line: 2,
        email: student.email,
        date: shift(-8),
        amountCents: 22000,
        reference: 'QA-HISTORY-PAYMENT-1',
        title: 'Inscripción histórica',
        category: 'inscripcion',
      },
    ];
    const paymentPreview = await imports.previewHistory(school.id, owner.id, {
      kind: 'PAYMENT',
      rows: paymentRows,
    });
    const paymentRequest = {
      kind: 'PAYMENT' as const,
      rows: paymentRows,
      previewToken: paymentPreview.previewToken!,
    };
    await imports.confirmHistory(school.id, owner.id, paymentRequest);
    await imports.confirmHistory(school.id, owner.id, paymentRequest);
    assert.equal(
      await db.ledgerEntry.count({
        where: {
          dojoId: school.id,
          status: 'PAID',
          title: 'Inscripción histórica',
        },
      }),
      1,
    );
    ok('historical payment retry creates one paid ledger entry');
    assert.equal(await db.feeCheckout.count(), 0);
    ok('historical import never creates an online checkout');
    const entryA = await db.ledgerEntry.create({
      data: {
        id: '00000000-0000-4000-8000-000000000001',
        dojoId: school.id,
        studentId: student.id,
        createdById: owner.id,
        kind: 'INCOME',
        category: 'examen',
        title: 'QA charge A',
        amountCents: 30000,
        occurredOn: new Date(shift(-5)),
      },
    });
    const entryB = await db.ledgerEntry.create({
      data: {
        id: '00000000-0000-4000-8000-000000000002',
        dojoId: school.id,
        studentId: student.id,
        createdById: owner.id,
        kind: 'INCOME',
        category: 'examen',
        title: 'QA charge B',
        amountCents: 40000,
        occurredOn: new Date(shift(-5)),
      },
    });
    await db.feeCheckout.create({
      data: {
        dojoId: school.id,
        entryId: entryB.id,
        status: 'PENDING',
        amountCents: 40000,
        feeCents: 400,
        testMode: false,
      },
    });
    const bankRows = [
      {
        line: 2,
        date: shift(-1),
        reference: 'QA-BANK-001',
        amountCents: 30000,
      },
      {
        line: 3,
        date: shift(-1),
        reference: 'QA-BANK-002',
        amountCents: 40000,
      },
    ];
    const bank = await imports.previewBank(school.id, owner.id, {
      rows: bankRows,
    });
    const selections = [entryA, entryB].map((entry, index) => ({
      line: index + 2,
      entryId: entry.id,
      expectedAmountCents: entry.amountCents,
      expectedUpdatedAt: entry.updatedAt.toISOString(),
    }));
    const beforeBatches = await db.recordImportBatch.count();
    await assert.rejects(
      () =>
        imports.confirmBank(school.id, owner.id, {
          rows: bankRows,
          previewToken: bank.previewToken!,
          selections,
        }),
      rejected(400),
    );
    assert.equal(
      (await db.ledgerEntry.findUniqueOrThrow({ where: { id: entryA.id } }))
        .status,
      'PENDING',
    );
    ok('a later protected charge rolls back the first ledger update');
    assert.equal(await db.recordImportBatch.count(), beforeBatches);
    assert.equal(
      await db.recordImportRow.count({ where: { kind: 'BANK' } }),
      0,
    );
    ok('failed bank batches leave no receipts or imported rows');
    const one = {
      rows: bankRows,
      previewToken: bank.previewToken!,
      selections: [selections[0]],
    };
    await imports.confirmBank(school.id, owner.id, one);
    await imports.confirmBank(school.id, owner.id, one);
    assert.equal(
      (await db.ledgerEntry.findUniqueOrThrow({ where: { id: entryA.id } }))
        .status,
      'PAID',
    );
    assert.equal(
      await db.recordImportRow.count({ where: { kind: 'BANK' } }),
      1,
    );
    ok(
      'an explicit single selection settles once and keeps the other charge untouched',
    );
    assert.equal(
      (await db.ledgerEntry.findUniqueOrThrow({ where: { id: entryB.id } }))
        .status,
      'PENDING',
    );
    ok('online pending payments remain protected');
    await assert.rejects(
      () =>
        imports.confirmBank(school.id, owner.id, {
          ...one,
          rows: [{ ...bankRows[0], amountCents: 1 }, bankRows[1]],
        }),
      rejected(400),
    );
    ok('source tampering invalidates the signed preview');
    const pause = await continuity.append(school.id, owner.id, student.id, {
      kind: 'PAUSE',
      startDate: today,
      endDate: shift(3),
      reason: 'QA pausa administrativa',
      expectedVersion: null,
      requestId: randomUUID(),
    });
    assert.equal(pause.state, 'PAUSED');
    ok('individual pause is persisted without changing the account');
    const onPause = await imports.previewHistory(school.id, owner.id, {
      kind: 'ATTENDANCE',
      rows: [{ ...source[0], date: today }],
    });
    assert.equal(onPause.errorCount, 1);
    ok('new attendance inside a pause cannot be imported');
    await imports.confirmHistory(school.id, owner.id, confirmation);
    assert.equal(
      await db.attendance.count({ where: { userId: student.id } }),
      1,
    );
    ok(
      'old imported history remains idempotent while the student is paused today',
    );
    const withdrawal = await continuity.append(
      school.id,
      owner.id,
      student.id,
      {
        kind: 'WITHDRAWAL',
        startDate: shift(-2),
        reason: 'QA retiro informado',
        expectedVersion: pause.version,
        requestId: randomUUID(),
      },
    );
    const afterWithdrawal = await imports.previewHistory(school.id, owner.id, {
      kind: 'ATTENDANCE',
      rows: [{ ...source[0], date: shift(-1) }],
    });
    assert.equal(afterWithdrawal.errorCount, 1);
    ok('a confirmed withdrawal excludes later imported attendance');
    const oldHistory = await imports.previewHistory(school.id, owner.id, {
      kind: 'ATTENDANCE',
      rows: [{ ...source[0], date: shift(-9) }],
    });
    assert.equal(oldHistory.readyCount, 1);
    ok('history before withdrawal is still importable');
    await db.attendance.create({
      data: {
        dojoId: school.id,
        userId: otherStudent.id,
        takenById: owner.id,
        date: new Date(shift(-4)),
        present: false,
      },
    });
    await db.absenceNotice.create({
      data: {
        dojoId: school.id,
        studentId: otherStudent.id,
        createdById: owner.id,
        reviewedById: owner.id,
        date: new Date(shift(-4)),
        status: 'JUSTIFIED',
        reason: 'QA justificada',
      },
    });
    const result = await reports.report(school.id, owner.id, shift(-28), today);
    assert.equal(result.summary.withdrawals, 1);
    assert.equal(result.summary.justified, 1);
    assert.equal(result.summary.absent, 0);
    ok('report separates confirmed withdrawal from justified absence');
    assert.ok(result.summary.withoutRecords >= 1);
    ok('report does not invent missing attendance for days without lists');
    const returned = await continuity.append(school.id, owner.id, student.id, {
      kind: 'RETURN',
      startDate: today,
      reason: 'QA retorno confirmado',
      expectedVersion: withdrawal.version,
      requestId: randomUUID(),
    });
    assert.equal(returned.state, 'ACTIVE');
    ok('return restores activity while keeping the transition history');
    await functions.save(school.id, owner.id, {
      email: coordinator.email,
      kind: 'COORDINATOR',
      startDate: today,
      endDate: shift(30),
      expectedVersion: null,
    });
    const auditGrant = await functions.save(school.id, owner.id, {
      email: auditor.email,
      kind: 'AUDITOR',
      startDate: today,
      endDate: shift(30),
      expectedVersion: null,
    });
    await assertReportAccess(prisma, school.id, coordinator.id);
    await assertReportAccess(prisma, school.id, auditor.id);
    ok('coordinator and auditor read only their assigned school reports');
    assert.equal(
      (await db.user.findUniqueOrThrow({ where: { id: auditor.id } })).role,
      'STUDENT',
    );
    assert.equal(
      (
        await db.dojoMembership.findUniqueOrThrow({
          where: { userId_dojoId: { userId: auditor.id, dojoId: school.id } },
        })
      ).role,
      'STUDENT',
    );
    ok('supplemental functions preserve the student account and enrollment');
    await assert.rejects(
      () => assertReportAccess(prisma, foreign.id, auditor.id),
      rejected(403),
    );
    ok('an auditor cannot read another school');
    await assert.rejects(
      () =>
        functions.save(school.id, coordinator.id, {
          email: outsider.email,
          kind: 'AUDITOR',
          startDate: today,
        }),
      rejected(403),
    );
    ok('a coordinator cannot grant privileges');
    await assert.rejects(
      () => imports.previewBank(school.id, auditor.id, { rows: bankRows }),
      rejected(403),
    );
    ok('an auditor cannot start financial import operations');
    await assert.rejects(
      () =>
        continuity.append(school.id, auditor.id, student.id, {
          kind: 'WITHDRAWAL',
          startDate: today,
          reason: 'QA denied',
          expectedVersion: returned.version,
          requestId: randomUUID(),
        }),
      rejected(403),
    );
    ok('read-only auditors cannot change student continuity');
    const tournament = await db.tournament.create({
      data: {
        dojoId: school.id,
        title: 'QA tournament',
        date: new Date(today),
        hosted: true,
        createdById: owner.id,
      },
    });
    const foreignTournament = await db.tournament.create({
      data: {
        dojoId: school.id,
        title: 'QA unassigned tournament',
        date: new Date(today),
        hosted: true,
        createdById: owner.id,
      },
    });
    const categories = await Promise.all(
      ['Tatami 1', 'Tatami 2'].map((name) =>
        db!.tournamentCategory.create({
          data: { tournamentId: tournament.id, name, discipline: 'KUMITE' },
        }),
      ),
    );
    const matches: TournamentMatch[] = [];
    for (const [index, category] of categories.entries()) {
      const entries = await Promise.all(
        ['Aka', 'Ao'].map((name) =>
          db!.tournamentEntry.create({
            data: {
              tournamentId: tournament.id,
              categoryId: category.id,
              name: `QA guest ${name} ${index}`,
            },
          }),
        ),
      );
      matches.push(
        await db.tournamentMatch.create({
          data: {
            categoryId: category.id,
            round: 1,
            slot: 1,
            akaEntryId: entries[0].id,
            aoEntryId: entries[1].id,
            tatami: String(index + 1),
            operationStatus: 'IN_PROGRESS',
          },
        }),
      );
    }
    const judgeGrant = await functions.save(school.id, owner.id, {
      email: judge.email,
      kind: 'TOURNAMENT_JUDGE',
      tournamentId: tournament.id,
      tatami: '1',
      startDate: today,
      endDate: shift(1),
      expectedVersion: null,
    });
    await assertFunctionAccess(
      prisma,
      school.id,
      judge.id,
      ['TOURNAMENT_JUDGE'],
      tournament.id,
      '1',
    );
    ok('judge access is tied to the assigned tournament and tatami');
    await assert.rejects(
      () =>
        assertFunctionAccess(
          prisma,
          school.id,
          judge.id,
          ['TOURNAMENT_JUDGE'],
          tournament.id,
          '2',
        ),
      rejected(403),
    );
    await assert.rejects(
      () => functions.judgeBoard(school.id, judge.id, foreignTournament.id),
      rejected(403),
    );
    ok('judge cannot read unassigned tatamis or tournaments');
    const board = await functions.judgeBoard(
      school.id,
      judge.id,
      tournament.id,
    );
    assert.equal(board.categories.length, 1);
    assert.ok(
      board.categories[0].matches.every((match) => match.tatami === '1'),
    );
    assert.ok(!JSON.stringify(board).includes(student.email));
    ok(
      'judge board contains only assigned matches and no student account data',
    );
    await desk.action(school.id, tournament.id, matches[0].id, judge.id, {
      requestId: randomUUID(),
      expectedVersion: 0,
      action: 'SCORE',
      side: 'AKA',
      value: 1,
    });
    ok('assigned judge can record a score through the real desk service');
    await assert.rejects(
      () =>
        desk.action(school.id, tournament.id, matches[1].id, judge.id, {
          requestId: randomUUID(),
          expectedVersion: 0,
          action: 'SCORE',
          side: 'AKA',
          value: 1,
        }),
      rejected(403),
    );
    ok('score writes are rejected outside the assigned tatami');
    const resultRequest = {
      requestId: randomUUID(),
      expectedVersion: 1,
      winnerEntryId: matches[0].akaEntryId!,
      note: 'QA resultado revisado',
    };
    await functions.result(
      school.id,
      judge.id,
      tournament.id,
      matches[0].id,
      resultRequest,
    );
    await functions.result(
      school.id,
      judge.id,
      tournament.id,
      matches[0].id,
      resultRequest,
    );
    assert.equal(
      (
        await db.tournamentMatch.findUniqueOrThrow({
          where: { id: matches[0].id },
        })
      ).winnerEntryId,
      resultRequest.winnerEntryId,
    );
    assert.equal(
      await db.tournamentDeskEvent.count({
        where: { requestId: resultRequest.requestId },
      }),
      1,
    );
    ok(
      'judge result confirmation is idempotent and retains the original result',
    );
    await functions.revoke(school.id, owner.id, judgeGrant.id, {
      expectedVersion: judgeGrant.version,
    });
    await assert.rejects(
      () => functions.judgeBoard(school.id, judge.id, tournament.id),
      rejected(403),
    );
    ok('revocation immediately removes judge access');
    await functions.revoke(school.id, owner.id, auditGrant.id, {
      expectedVersion: auditGrant.version,
    });
    await assert.rejects(
      () => assertReportAccess(prisma, school.id, auditor.id),
      rejected(403),
    );
    ok(
      'revocation immediately removes audit access without changing enrollment',
    );
    assert.ok(
      (await db.auditEvent.count({ where: { dojoId: school.id } })) >= 8,
    );
    ok('mutations retain an administrative audit history');
    console.log(
      `PASS ${checks} school expansion PostgreSQL scenarios; no external mail, push or payment transports used`,
    );
  } finally {
    await db?.$disconnect();
    if (created)
      await admin.$executeRawUnsafe(`DROP DATABASE "${name}" WITH (FORCE)`);
    await admin.$disconnect();
    console.log('QA expansion database removed');
  }
}
main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
