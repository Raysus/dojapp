import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, RecordImportKind } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { normalizeRut } from '../common/rut';
import { PrismaService } from '../prisma/prisma.service';
import { nowInChile } from '../schedule/schedule.util';
import {
  loadContinuityEvents,
  studentStateOn,
} from '../school-records/continuity.rules';
import { assertReportAccess } from '../school-functions/function-access';
import { calendarChanges } from '../school-operations/class-calendar';
import {
  BankConfirmDto,
  BankAllocateDto,
  BankPreviewDto,
  HistoryConfirmDto,
  HistoryPreviewDto,
} from './record-imports.dto';
import {
  fingerprint,
  historicalDate,
  identityProblems,
  normalizedBank,
  normalizedHistory,
  signPreview,
  verifyPreview,
} from './record-imports.rules';

export type ImportReviewRow = {
  line: number;
  date: string;
  status: 'READY' | 'EXISTING' | 'DUPLICATE' | 'ERROR';
  problems: string[];
  fingerprint: string;
  payloadHash: string;
  studentId?: string;
  studentName?: string;
  targetId?: string;
  reference?: string;
  amountCents?: number;
};
type Review = {
  rows: ImportReviewRow[];
  readyCount: number;
  existingCount: number;
  duplicateCount: number;
  errorCount: number;
  canConfirm: boolean;
};
const review = (rows: ImportReviewRow[]): Review => ({
  rows,
  readyCount: rows.filter((row) => row.status === 'READY').length,
  existingCount: rows.filter((row) => row.status === 'EXISTING').length,
  duplicateCount: rows.filter((row) => row.status === 'DUPLICATE').length,
  errorCount: rows.filter((row) => row.status === 'ERROR').length,
  canConfirm:
    !rows.some((row) => row.status === 'ERROR') &&
    rows.some((row) => ['READY', 'EXISTING'].includes(row.status)),
});
const day = (value: Date) => value.toISOString().slice(0, 10);
const key = (userId: string, date: string, slotId: string) =>
  `${userId}:${date}:${slotId}`;

@Injectable()
export class RecordImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly config: ConfigService,
  ) {}
  private secret() {
    return this.config.getOrThrow<string>('JWT_SECRET');
  }
  private limits(rows: Array<{ line: number }>) {
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      rows.length > 500 ||
      new Set(rows.map((row) => row.line)).size !== rows.length
    )
      throw new BadRequestException(
        'Carga entre 1 y 500 filas con números de fila distintos.',
      );
  }
  private historyKind(dto: HistoryPreviewDto): RecordImportKind {
    if (!['ATTENDANCE', 'PAYMENT'].includes(dto.kind))
      throw new BadRequestException('Elige asistencia o pagos históricos.');
    return dto.kind === 'ATTENDANCE' ? 'HISTORY_ATTENDANCE' : 'HISTORY_PAYMENT';
  }
  async batches(dojoId: string, actorId: string) {
    await assertReportAccess(this.prisma, dojoId, actorId);
    const batches = await this.prisma.recordImportBatch.findMany({
      where: { dojoId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        kind: true,
        createdAt: true,
        _count: { select: { rows: true } },
      },
    });
    await assertReportAccess(this.prisma, dojoId, actorId);
    return batches.map((batch) => ({
      id: batch.id,
      kind: batch.kind,
      createdAt: batch.createdAt,
      count: batch._count.rows,
    }));
  }
  async previewHistory(
    dojoId: string,
    actorId: string,
    dto: HistoryPreviewDto,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    this.limits(dto.rows);
    const kind = this.historyKind(dto);
    const digest = fingerprint(dto.rows.map(normalizedHistory));
    const result = await this.historyReview(this.prisma, dojoId, dto);
    return {
      ...result,
      previewToken: result.errorCount
        ? null
        : signPreview(this.secret(), actorId, dojoId, kind, digest),
    };
  }
  private async historyReview(
    db: Prisma.TransactionClient,
    dojoId: string,
    dto: HistoryPreviewDto,
  ): Promise<Review> {
    const kind = this.historyKind(dto);
    const input = dto.rows.map(normalizedHistory);
    const dates = input
      .map((row) => row.date)
      .filter((date) => historicalDate(date))
      .sort();
    const members = await db.dojoMembership.findMany({
      where: {
        dojoId,
        role: 'STUDENT',
        user: {
          OR: [
            { id: { in: input.map((row) => row.studentId).filter(Boolean) } },
            { email: { in: input.map((row) => row.email).filter(Boolean) } },
            {
              rut: {
                in: input.flatMap((row) =>
                  normalizeRut(row.rut) ? [normalizeRut(row.rut)!] : [],
                ),
              },
            },
          ],
        },
      },
      select: {
        userId: true,
        user: { select: { id: true, name: true, email: true, rut: true } },
      },
    });
    const continuity = await loadContinuityEvents(
      db,
      dojoId,
      members.map((member) => member.userId),
    );
    const slots = await db.classSlot.findMany({
      where: {
        dojoId,
        id: { in: input.map((row) => row.slotId).filter(Boolean) },
      },
    });
    const changes = dates.length
      ? await calendarChanges(db, [dojoId], dates[0], dates[dates.length - 1])
      : [];
    const base: ImportReviewRow[] = input.map((row, index) => {
      const problems = identityProblems(dto.rows[index]);
      const date = historicalDate(row.date);
      if (!date)
        problems.push('La fecha debe ser válida y no puede ser futura.');
      const matches = members.filter(
        (member) =>
          (!row.studentId || member.userId === row.studentId) &&
          (!row.email || member.user.email.toLowerCase() === row.email) &&
          (!row.rut || member.user.rut === normalizeRut(row.rut)),
      );
      const student = matches.length === 1 ? matches[0] : null;
      if (!student)
        problems.push(
          'Los datos no identifican a un único alumno matriculado de esta escuela.',
        );
      if (dto.kind === 'ATTENDANCE') {
        if (typeof row.present !== 'boolean')
          problems.push('Indica presente o ausente.');
        if (row.late && !row.present)
          problems.push('Una tardanza debe corresponder a un alumno presente.');
        const slot = slots.find((candidate) => candidate.id === row.slotId);
        if (
          row.slotId &&
          (!slot ||
            (date && slot.weekday !== (date.getUTCDay() || 7)) ||
            (slot.archivedAt && date && date >= slot.archivedAt))
        )
          problems.push(
            'El horario no corresponde a esa fecha de esta escuela.',
          );
        if (
          changes.some(
            (change) =>
              change.status === 'CANCELLED' &&
              day(change.date) === row.date &&
              (!change.slotId || change.slotId === row.slotId),
          )
        )
          problems.push('La clase estaba suspendida en esa fecha.');
      } else {
        if (
          !Number.isSafeInteger(row.amountCents) ||
          (row.amountCents ?? 0) < 1 ||
          (row.amountCents ?? 0) > 1000000000
        )
          problems.push(
            'El monto debe ser un entero positivo en pesos chilenos.',
          );
        if (row.reference.length < 3)
          problems.push(
            'Indica una referencia histórica única de al menos 3 caracteres.',
          );
        if (row.title.length < 3)
          problems.push('Indica un concepto de al menos 3 caracteres.');
        if (row.category === 'mensualidad' && !row.period)
          problems.push('Las mensualidades necesitan un período YYYY-MM.');
        if (
          row.period &&
          (row.category !== 'mensualidad' ||
            !/^20\d{2}-(0[1-9]|1[0-2])$/.test(row.period) ||
            row.period > nowInChile().date.slice(0, 7))
        )
          problems.push('Revisa el período histórico de la mensualidad.');
      }
      const identity =
        dto.kind === 'ATTENDANCE'
          ? [
              'attendance',
              student?.userId ?? row.studentId,
              row.date,
              row.slotId,
            ]
          : ['payment', row.reference];
      return {
        line: row.line,
        date: row.date,
        status: problems.length ? 'ERROR' : 'READY',
        problems,
        fingerprint: fingerprint(identity),
        payloadHash: fingerprint({
          ...row,
          line: undefined,
          studentId: student?.userId ?? row.studentId,
          email: undefined,
          rut: undefined,
        }),
        ...(student
          ? {
              studentId: student.userId,
              studentName: student.user.name ?? 'Alumno',
            }
          : {}),
        ...(dto.kind === 'PAYMENT'
          ? {
              reference: row.reference,
              amountCents: row.amountCents ?? undefined,
            }
          : {}),
      };
    });
    const seen = new Set<string>();
    for (const row of base) {
      if (seen.has(row.fingerprint)) {
        row.problems.push(
          'La sesión o referencia se repite dentro del archivo.',
        );
        row.status = 'ERROR';
      }
      seen.add(row.fingerprint);
    }
    const prior = await db.recordImportRow.findMany({
      where: {
        dojoId,
        kind,
        fingerprint: { in: base.map((row) => row.fingerprint) },
      },
    });
    const students = [
      ...new Set(base.flatMap((row) => (row.studentId ? [row.studentId] : []))),
    ];
    const existingAttendance =
      dto.kind === 'ATTENDANCE' && dates.length
        ? await db.attendance.findMany({
            where: {
              dojoId,
              userId: { in: students },
              date: {
                gte: new Date(dates[0]),
                lte: new Date(dates[dates.length - 1]),
              },
            },
          })
        : [];
    const existingPayments =
      dto.kind === 'PAYMENT' && dates.length
        ? await db.ledgerEntry.findMany({
            where: {
              dojoId,
              studentId: { in: students },
              kind: 'INCOME',
              OR: [
                {
                  occurredOn: {
                    gte: new Date(dates[0]),
                    lte: new Date(dates[dates.length - 1]),
                  },
                },
                {
                  period: {
                    in: input.map((row) => row.period).filter(Boolean),
                  },
                },
              ],
            },
          })
        : [];
    for (const row of base) {
      if (row.status === 'ERROR') continue;
      const previous = prior.find(
        (candidate) => candidate.fingerprint === row.fingerprint,
      );
      if (previous) {
        if (previous.payloadHash !== row.payloadHash) {
          row.problems.push(
            'La referencia ya fue importada con otros datos. Revisa el registro original.',
          );
          row.status = 'ERROR';
        } else {
          row.status = 'DUPLICATE';
          row.targetId = previous.targetId;
        }
        continue;
      }
      const source = input.find((candidate) => candidate.line === row.line)!;
      if (dto.kind === 'ATTENDANCE') {
        const existing = existingAttendance.find(
          (candidate) =>
            key(candidate.userId, day(candidate.date), candidate.slotId) ===
            key(row.studentId!, row.date, source.slotId),
        );
        if (existing) {
          if (
            existing.present === source.present &&
            existing.late === source.late
          ) {
            row.status = 'EXISTING';
            row.targetId = existing.id;
          } else {
            row.status = 'ERROR';
            row.problems.push(
              'Ya hay asistencia distinta para este alumno y sesión. No se sobrescribirá.',
            );
          }
        }
      } else {
        const samePeriod = source.period
          ? existingPayments.find(
              (candidate) =>
                candidate.studentId === row.studentId &&
                candidate.period === source.period,
            )
          : null;
        const similar = existingPayments.filter(
          (candidate) =>
            candidate.studentId === row.studentId &&
            day(candidate.occurredOn) === row.date &&
            candidate.amountCents === source.amountCents &&
            candidate.status === 'PAID',
        );
        const existing =
          samePeriod ?? (similar.length === 1 ? similar[0] : null);
        if (
          existing &&
          existing.status === 'PAID' &&
          existing.amountCents === source.amountCents &&
          day(existing.paidOn ?? existing.occurredOn) === row.date &&
          existing.category === source.category &&
          !existing.parentChargeId
        ) {
          row.status = 'EXISTING';
          row.targetId = existing.id;
        } else if (samePeriod || similar.length) {
          row.status = 'ERROR';
          row.problems.push(
            'Existe un cobro o pago semejante. Revísalo en Caja antes de importar; no se modificará.',
          );
        }
      }
    }
    for (const row of base) {
      if (
        row.status === 'READY' &&
        row.studentId &&
        studentStateOn(continuity.get(row.studentId) ?? [], row.date) !==
          'ACTIVE'
      ) {
        row.status = 'ERROR';
        row.problems.push(
          'La fecha corresponde a una pausa o retiro del alumno. Se conserva el historial ya registrado.',
        );
      }
    }
    return review(base);
  }
  async confirmHistory(
    dojoId: string,
    actorId: string,
    dto: HistoryConfirmDto,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    this.limits(dto.rows);
    const kind = this.historyKind(dto),
      digest = fingerprint(dto.rows.map(normalizedHistory));
    verifyPreview(
      this.secret(),
      actorId,
      dojoId,
      kind,
      digest,
      dto.previewToken,
    );
    return this.prisma.$transaction(
      async (tx) => {
        await this.lock(tx, dojoId, actorId);
        const existing = await tx.recordImportBatch.findUnique({
          where: {
            dojoId_kind_fingerprint: { dojoId, kind, fingerprint: digest },
          },
          include: { _count: { select: { rows: true } } },
        });
        if (existing)
          return {
            id: existing.id,
            count: existing._count.rows,
            repeated: true,
          };
        const result = await this.historyReview(tx, dojoId, dto);
        if (result.errorCount)
          throw new ConflictException(
            'Los datos o el calendario cambiaron. Genera una nueva vista previa; no se importó ninguna fila.',
          );
        const pending = result.rows.filter((row) => row.status !== 'DUPLICATE');
        if (!pending.length) return { id: null, count: 0, repeated: true };
        const dojo = await tx.dojo.findUniqueOrThrow({
          where: { id: dojoId },
          select: { organizationId: true },
        });
        const batch = await tx.recordImportBatch.create({
          data: { dojoId, actorId, kind, fingerprint: digest },
        });
        for (const row of pending) {
          const source = normalizedHistory(
            dto.rows.find((candidate) => candidate.line === row.line)!,
          );
          let targetId = row.targetId;
          if (!targetId) {
            if (dto.kind === 'ATTENDANCE') {
              const created = await tx.attendance.create({
                data: {
                  dojoId,
                  userId: row.studentId!,
                  date: new Date(row.date),
                  slotId: source.slotId,
                  present: source.present!,
                  late: source.late,
                  takenById: actorId,
                  note: 'Importación de historial validada por el profesor',
                },
              });
              targetId = created.id;
            } else {
              const created = await tx.ledgerEntry.create({
                data: {
                  dojoId,
                  organizationId: dojo.organizationId,
                  createdById: actorId,
                  studentId: row.studentId,
                  period: source.period || null,
                  kind: 'INCOME',
                  status: 'PAID',
                  category: source.category,
                  title: source.title,
                  note: `Importación histórica · Ref. ${source.reference}`,
                  amountCents: source.amountCents!,
                  currency: 'CLP',
                  occurredOn: new Date(row.date),
                  paidOn: new Date(row.date),
                },
              });
              targetId = created.id;
            }
          }
          await tx.recordImportRow.create({
            data: {
              batchId: batch.id,
              dojoId,
              kind,
              fingerprint: row.fingerprint,
              payloadHash: row.payloadHash,
              line: row.line,
              targetId,
            },
          });
        }
        await this.audit(
          tx,
          dojoId,
          actorId,
          batch.id,
          `Importó o vinculó ${pending.length} registros históricos de ${dto.kind === 'ATTENDANCE' ? 'asistencia' : 'pagos'}`,
        );
        return { id: batch.id, count: pending.length, repeated: false };
      },
      { timeout: 30000 },
    );
  }
  async previewBank(dojoId: string, actorId: string, dto: BankPreviewDto) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    this.limits(dto.rows);
    const rows = await this.bankReview(this.prisma, dojoId, dto);
    const charges = await this.prisma.ledgerEntry.findMany({
      where: {
        dojoId,
        kind: 'INCOME',
        status: 'PENDING',
        currency: 'CLP',
        parentChargeId: null,
      },
      orderBy: [{ dueOn: 'asc' }, { createdAt: 'asc' }],
      take: 500,
      select: {
        id: true,
        title: true,
        amountCents: true,
        updatedAt: true,
        student: { select: { name: true } },
      },
    });
    const result = review(rows);
    const digest = fingerprint(dto.rows.map(normalizedBank));
    return {
      ...result,
      previewToken: result.errorCount
        ? null
        : signPreview(this.secret(), actorId, dojoId, 'BANK', digest),
      charges: charges.map((charge) => ({
        id: charge.id,
        title: charge.title,
        amountCents: charge.amountCents,
        updatedAt: charge.updatedAt.toISOString(),
        studentName: charge.student?.name ?? null,
      })),
    };
  }
  private async bankReview(
    db: Prisma.TransactionClient,
    dojoId: string,
    dto: BankPreviewDto,
  ) {
    const input = dto.rows.map(normalizedBank);
    const identities = input.map((row) => fingerprint(['bank', row.reference]));
    const prior = await db.recordImportRow.findMany({
      where: { dojoId, kind: 'BANK', fingerprint: { in: identities } },
    });
    const seen = new Set<string>();
    return input.map((row, index): ImportReviewRow => {
      const problems: string[] = [];
      if (!historicalDate(row.date))
        problems.push('La fecha debe ser válida y no futura.');
      if (
        !Number.isSafeInteger(row.amountCents) ||
        row.amountCents < 1 ||
        row.amountCents > 1000000000
      )
        problems.push(
          'Solo se admiten abonos positivos enteros en pesos chilenos.',
        );
      if (row.reference.length < 3)
        problems.push(
          'Indica una referencia bancaria única de al menos 3 caracteres.',
        );
      if (seen.has(identities[index]))
        problems.push('La referencia se repite dentro de la cartola.');
      seen.add(identities[index]);
      const payloadHash = fingerprint({ ...row, line: undefined });
      const previous = prior.find(
        (candidate) => candidate.fingerprint === identities[index],
      );
      if (previous && previous.payloadHash !== payloadHash)
        problems.push(
          'Esta referencia bancaria ya se importó con otros datos.',
        );
      return {
        line: row.line,
        date: row.date,
        reference: row.reference,
        amountCents: row.amountCents,
        fingerprint: identities[index],
        payloadHash,
        status: problems.length ? 'ERROR' : previous ? 'DUPLICATE' : 'READY',
        problems,
        ...(previous ? { targetId: previous.targetId } : {}),
      };
    });
  }
  async confirmAllocatedBank(
    dojoId: string,
    actorId: string,
    dto: BankAllocateDto,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    this.limits(dto.rows);
    const selected = [...dto.selections].sort(
      (a, b) => a.entryId.localeCompare(b.entryId) || a.line - b.line,
    );
    if (
      !selected.length ||
      selected.length > 1000 ||
      new Set(selected.map((s) => `${s.line}:${s.entryId}`)).size !==
        selected.length ||
      selected.some(
        (s) =>
          !Number.isSafeInteger(s.amountCents) ||
          s.amountCents < 1 ||
          s.amountCents > 1000000000,
      )
    )
      throw new BadRequestException(
        'Revisa los montos y evita repetir un cobro dentro del mismo abono.',
      );
    const digest = fingerprint(dto.rows.map(normalizedBank));
    verifyPreview(
      this.secret(),
      actorId,
      dojoId,
      'BANK',
      digest,
      dto.previewToken,
    );
    const batchHash = fingerprint(['BANK_ALLOCATIONS_V1', digest, selected]);
    return this.prisma.$transaction(
      async (tx) => {
        await this.lock(tx, dojoId, actorId);
        const previous = await tx.recordImportBatch.findUnique({
          where: {
            dojoId_kind_fingerprint: {
              dojoId,
              kind: 'BANK',
              fingerprint: batchHash,
            },
          },
          include: { _count: { select: { allocations: true, rows: true } } },
        });
        if (previous)
          return {
            id: previous.id,
            count: previous._count.rows,
            allocations: previous._count.allocations,
            repeated: true,
          };
        const rows = await this.bankReview(tx, dojoId, dto);
        if (rows.some((r) => r.status === 'ERROR'))
          throw new ConflictException(
            'La cartola contiene errores. Compruébala nuevamente.',
          );
        const usedRows = rows.filter((r) =>
          selected.some((s) => s.line === r.line),
        );
        if (
          selected.some((s) => !rows.some((r) => r.line === s.line)) ||
          usedRows.some((r) => r.status !== 'READY')
        )
          throw new ConflictException(
            'Un abono no está disponible o ya fue conciliado. No se modificaron saldos.',
          );
        for (const row of usedRows) {
          const sum = selected
            .filter((s) => s.line === row.line)
            .reduce((a, s) => a + s.amountCents, 0);
          if (sum !== row.amountCents)
            throw new BadRequestException(
              `Distribuye exactamente el importe del abono de la fila ${row.line}.`,
            );
        }
        const ids = [...new Set(selected.map((s) => s.entryId))];
        for (const id of ids)
          await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id"=${id} FOR UPDATE`;
        const entries = await tx.ledgerEntry.findMany({
          where: { id: { in: ids }, dojoId },
        });
        for (const id of ids) {
          const entry = entries.find((e) => e.id === id),
            items = selected.filter((s) => s.entryId === id);
          if (
            !entry ||
            entry.kind !== 'INCOME' ||
            entry.status !== 'PENDING' ||
            entry.currency !== 'CLP' ||
            entry.parentChargeId
          )
            throw new ConflictException(
              'Un cobro dejó de estar disponible. Actualiza los saldos.',
            );
          if (
            items.some(
              (s) =>
                s.expectedAmountCents !== entry.amountCents ||
                s.expectedUpdatedAt !== entry.updatedAt.toISOString(),
            ) ||
            items.reduce((a, s) => a + s.amountCents, 0) > entry.amountCents
          )
            throw new ConflictException(
              'La distribución supera el saldo o el cobro cambió. Genera una nueva vista previa.',
            );
          if (
            await tx.feeCheckout.count({
              where: {
                entryId: id,
                testMode: false,
                OR: [
                  { status: 'PAID' },
                  {
                    reconciledAt: null,
                    OR: [
                      { status: 'PENDING' },
                      {
                        paymentStatus: {
                          in: ['requires_review', 'completed_requires_review'],
                        },
                      },
                    ],
                  },
                ],
              },
            })
          )
            throw new BadRequestException(
              'Concilia los intentos en línea antes de registrar abonos bancarios.',
            );
          if (
            entry.studentId &&
            entry.period &&
            (await tx.feeMandate.count({
              where: {
                dojoId,
                studentId: entry.studentId,
                status: { in: ['PENDING', 'AUTHORIZED'] },
              },
            }))
          )
            throw new BadRequestException(
              'Revisa el cobro automático antes de registrar abonos bancarios.',
            );
        }
        const batch = await tx.recordImportBatch.create({
          data: { dojoId, actorId, kind: 'BANK', fingerprint: batchHash },
        });
        for (const entry of entries) {
          let balance = entry.amountCents;
          for (const item of selected.filter((s) => s.entryId === entry.id)) {
            const row = usedRows.find((r) => r.line === item.line)!;
            const date = new Date(row.date),
              full = item.amountCents === balance;
            const receipt = full
              ? entry
              : await tx.ledgerEntry.create({
                  data: {
                    dojoId,
                    organizationId: entry.organizationId,
                    studentId: entry.studentId,
                    createdById: actorId,
                    parentChargeId: entry.id,
                    kind: 'INCOME',
                    status: 'PAID',
                    category: entry.category,
                    title: `Abono bancario · ${entry.title}`.slice(0, 200),
                    note: 'Conciliación bancaria confirmada por el responsable',
                    amountCents: item.amountCents,
                    currency: 'CLP',
                    occurredOn: date,
                    paidOn: date,
                  },
                });
            await tx.bankAllocation.create({
              data: {
                batchId: batch.id,
                entryId: entry.id,
                paymentEntryId: receipt.id,
                line: item.line,
                amountCents: item.amountCents,
                sourceFingerprint: row.fingerprint,
              },
            });
            await tx.ledgerEntry.update({
              where: { id: entry.id },
              data: {
                amountCents: full ? balance : balance - item.amountCents,
                status: full ? 'PAID' : 'PENDING',
                paidOn: full ? date : null,
                ...(full ? { occurredOn: date } : {}),
              },
            });
            balance -= item.amountCents;
          }
        }
        for (const row of usedRows)
          await tx.recordImportRow.create({
            data: {
              batchId: batch.id,
              dojoId,
              kind: 'BANK',
              fingerprint: row.fingerprint,
              payloadHash: row.payloadHash,
              line: row.line,
              targetId: batch.id,
            },
          });
        await this.audit(
          tx,
          dojoId,
          actorId,
          batch.id,
          `Distribuyó ${usedRows.length} abonos bancarios entre ${ids.length} cobros; ${selected.length} asignaciones.`,
        );
        return {
          id: batch.id,
          count: usedRows.length,
          allocations: selected.length,
          repeated: false,
        };
      },
      { timeout: 30000 },
    );
  }
  async confirmBank(dojoId: string, actorId: string, dto: BankConfirmDto) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    this.limits(dto.rows);
    if (
      !dto.selections.length ||
      dto.selections.length > 500 ||
      new Set(dto.selections.map((row) => row.line)).size !==
        dto.selections.length ||
      new Set(dto.selections.map((row) => row.entryId)).size !==
        dto.selections.length
    )
      throw new BadRequestException(
        'Selecciona cobros distintos para los abonos que deseas conciliar.',
      );
    const digest = fingerprint(dto.rows.map(normalizedBank));
    verifyPreview(
      this.secret(),
      actorId,
      dojoId,
      'BANK',
      digest,
      dto.previewToken,
    );
    const batchHash = fingerprint([
      digest,
      [...dto.selections].sort((a, b) => a.line - b.line),
    ]);
    return this.prisma.$transaction(
      async (tx) => {
        await this.lock(tx, dojoId, actorId);
        const existing = await tx.recordImportBatch.findUnique({
          where: {
            dojoId_kind_fingerprint: {
              dojoId,
              kind: 'BANK',
              fingerprint: batchHash,
            },
          },
          include: { _count: { select: { rows: true } } },
        });
        if (existing)
          return {
            id: existing.id,
            count: existing._count.rows,
            repeated: true,
          };
        const rows = await this.bankReview(tx, dojoId, dto);
        if (rows.some((row) => row.status === 'ERROR'))
          throw new ConflictException(
            'La cartola cambió o contiene errores. No se concilió ningún cobro.',
          );
        const batch = await tx.recordImportBatch.create({
          data: { dojoId, actorId, kind: 'BANK', fingerprint: batchHash },
        });
        let count = 0;
        for (const selection of [...dto.selections].sort((a, b) =>
          a.entryId.localeCompare(b.entryId),
        )) {
          const row = rows.find(
            (candidate) => candidate.line === selection.line,
          );
          if (!row)
            throw new BadRequestException(
              'La selección no pertenece a esta cartola.',
            );
          if (row.status === 'DUPLICATE') {
            if (row.targetId !== selection.entryId)
              throw new ConflictException(
                'Este abono ya fue conciliado con otro cobro.',
              );
            continue;
          }
          await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id"=${selection.entryId} FOR UPDATE`;
          const entry = await tx.ledgerEntry.findFirst({
            where: { id: selection.entryId, dojoId },
          });
          if (
            !entry ||
            entry.kind !== 'INCOME' ||
            entry.status !== 'PENDING' ||
            entry.currency !== 'CLP' ||
            entry.parentChargeId
          )
            throw new ConflictException(
              'El cobro ya no está disponible para conciliar.',
            );
          if (
            entry.amountCents !== row.amountCents ||
            entry.amountCents !== selection.expectedAmountCents ||
            entry.updatedAt.toISOString() !== selection.expectedUpdatedAt
          )
            throw new ConflictException(
              'El saldo o el cobro cambió. Genera una nueva vista previa.',
            );
          if (
            (await tx.familyLedgerAdjustment.count({
              where: { entryId: entry.id },
            })) ||
            (await tx.ledgerEntry.count({
              where: { parentChargeId: entry.id },
            }))
          )
            throw new BadRequestException(
              'Este cobro tiene abonos o ajustes familiares. Revísalo desde Pagos por familia.',
            );
          if (
            await tx.feeCheckout.count({
              where: {
                entryId: entry.id,
                testMode: false,
                OR: [
                  { status: 'PAID' },
                  {
                    reconciledAt: null,
                    OR: [
                      { status: 'PENDING' },
                      {
                        paymentStatus: {
                          in: ['requires_review', 'completed_requires_review'],
                        },
                      },
                    ],
                  },
                ],
              },
            })
          )
            throw new BadRequestException(
              'Este cobro tiene un pago en línea aprobado o por conciliar. Verifica el proveedor antes de registrar un pago manual.',
            );
          if (
            entry.period &&
            entry.studentId &&
            (await tx.feeMandate.count({
              where: {
                dojoId,
                studentId: entry.studentId,
                status: { in: ['PENDING', 'AUTHORIZED'] },
              },
            }))
          )
            throw new BadRequestException(
              'El alumno tiene un cobro automático activo o pendiente. Revísalo antes de conciliar.',
            );
          await tx.ledgerEntry.update({
            where: { id: entry.id },
            data: { status: 'PAID', paidOn: new Date(row.date) },
          });
          await tx.recordImportRow.create({
            data: {
              batchId: batch.id,
              dojoId,
              kind: 'BANK',
              fingerprint: row.fingerprint,
              payloadHash: row.payloadHash,
              line: row.line,
              targetId: entry.id,
            },
          });
          count++;
        }
        await this.audit(
          tx,
          dojoId,
          actorId,
          batch.id,
          `Concilió ${count} abonos bancarios revisados explícitamente`,
        );
        return { id: batch.id, count, repeated: count === 0 };
      },
      { timeout: 30000 },
    );
  }
  private async lock(
    tx: Prisma.TransactionClient,
    dojoId: string,
    actorId: string,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
    const member = await tx.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
      select: { role: true },
    });
    if (member?.role !== 'PROFESSOR')
      throw new ForbiddenException(
        'Solo el profesor responsable puede confirmar esta operación.',
      );
  }
  private audit(
    tx: Prisma.TransactionClient,
    dojoId: string,
    actorId: string,
    batchId: string,
    summary: string,
  ) {
    return tx.auditEvent.create({
      data: {
        dojoId,
        actorId,
        entity: 'RecordImportBatch',
        entityId: batchId,
        action: 'IMPORT_CONFIRMED',
        summary,
      },
    });
  }
}
