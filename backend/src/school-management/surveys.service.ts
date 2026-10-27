import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { guardianManaged } from '../authorization/student-access';
import { nowInChile } from '../schedule/schedule.util';
import {
  continuityAudit,
  schoolLock,
  staffAccess,
  validDay,
} from './continuity-access';
import { queueSurveyNotices } from './survey-notifications.service';
import {
  loadContinuityEvents,
  studentStateOn,
} from '../school-records/continuity.rules';

export type SurveyQuestion = {
  id: string;
  type: 'CHOICE' | 'TEXT';
  title: string;
  required: boolean;
  options: { id: string; label: string }[];
};
export type SurveyDraftInput = {
  title: string;
  description?: string;
  closesOn?: string | null;
  notifyOnPublish?: boolean;
  reminderDaysBefore?: number | null;
  noticeChannels?: string[];
  questions: {
    title: string;
    type: 'CHOICE' | 'TEXT';
    required: boolean;
    options?: { label: string }[];
  }[];
  expectedUpdatedAt?: string;
};
export type SurveyAnswerInput = {
  questionId: string;
  optionId?: string;
  text?: string;
};
type SurveyRow = {
  id: string;
  title: string;
  description: string;
  questions: Prisma.JsonValue;
  status: string;
  closesOn: Date | null;
  publishedAt: Date | null;
  closedAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  notifyOnPublish: boolean;
  reminderDaysBefore: number | null;
  noticeChannels: string[];
};
const publicFields = {
  id: true,
  title: true,
  description: true,
  questions: true,
  status: true,
  closesOn: true,
  publishedAt: true,
  closedAt: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  notifyOnPublish: true,
  reminderDaysBefore: true,
  noticeChannels: true,
} satisfies Prisma.FamilySurveySelect;
const MAX_RESPONSES = 5000;
const PRIVACY_NOTE =
  'Los resultados se muestran agrupados y sin nombre desde tres respuestas por pregunta. El sistema registra la cuenta para evitar respuestas duplicadas; no es una encuesta anónima. No incluyas nombres, datos de salud ni otros datos sensibles en los comentarios.';

@Injectable()
export class SurveysService {
  constructor(private readonly prisma: PrismaService) {}

  private questions(value: Prisma.JsonValue): SurveyQuestion[] {
    return value as unknown as SurveyQuestion[];
  }
  private open(row: Pick<SurveyRow, 'status' | 'closesOn'>) {
    return (
      row.status === 'PUBLISHED' &&
      (!row.closesOn ||
        row.closesOn.toISOString().slice(0, 10) >= nowInChile().date)
    );
  }
  private summary(row: SurveyRow) {
    return { ...row, acceptingResponses: this.open(row) };
  }
  private expectVersion(actual: Date, expected?: string) {
    if (!expected || actual.toISOString() !== expected)
      throw new ConflictException(
        'La encuesta cambió. Actualiza antes de continuar.',
      );
  }
  private clean(input: SurveyDraftInput) {
    if (
      !input ||
      typeof input !== 'object' ||
      typeof input.title !== 'string' ||
      (input.description !== undefined &&
        typeof input.description !== 'string') ||
      (input.closesOn != null && typeof input.closesOn !== 'string')
    )
      throw new BadRequestException('Revisa los datos de la encuesta.');
    const title = input.title.trim();
    const description = (input.description ?? '').trim();
    if (title.length < 3 || title.length > 160 || description.length > 1500)
      throw new BadRequestException(
        'Revisa el título y la descripción de la encuesta.',
      );
    if (
      !Array.isArray(input.questions) ||
      !input.questions.length ||
      input.questions.length > 20
    )
      throw new BadRequestException('Agrega entre una y veinte preguntas.');
    const questions: SurveyQuestion[] = input.questions.map((question) => {
      if (
        !question ||
        typeof question !== 'object' ||
        typeof question.title !== 'string' ||
        (question.options !== undefined && !Array.isArray(question.options))
      )
        throw new BadRequestException(
          'Revisa las preguntas y sus alternativas.',
        );
      const text = question.title.trim();
      if (
        !['CHOICE', 'TEXT'].includes(question.type) ||
        text.length < 3 ||
        text.length > 300 ||
        typeof question.required !== 'boolean'
      )
        throw new BadRequestException(
          'Revisa el texto y el tipo de cada pregunta.',
        );
      const options =
        question.type === 'CHOICE' ? (question.options ?? []) : [];
      if (
        question.type === 'CHOICE' &&
        (options.length < 2 || options.length > 10)
      )
        throw new BadRequestException(
          'Cada pregunta de alternativas necesita entre dos y diez opciones.',
        );
      if (
        options.some(
          (o) => !o || typeof o !== 'object' || typeof o.label !== 'string',
        )
      )
        throw new BadRequestException('Revisa el texto de las alternativas.');
      const labels = options.map((o) => o.label.trim());
      if (
        labels.some((label) => !label || label.length > 150) ||
        new Set(labels.map((label) => label.toLocaleLowerCase('es'))).size !==
          labels.length
      )
        throw new BadRequestException(
          'Completa alternativas distintas, de hasta 150 caracteres.',
        );
      return {
        id: randomUUID(),
        type: question.type,
        title: text,
        required: question.type === 'TEXT' ? false : question.required,
        options: labels.map((label) => ({ id: randomUUID(), label })),
      };
    });
    const closesOn = input.closesOn ? validDay(input.closesOn, true) : null;
    const notifyOnPublish = input.notifyOnPublish ?? false;
    const reminderDaysBefore = input.reminderDaysBefore ?? null;
    const channels = input.noticeChannels ?? [];
    if (
      typeof notifyOnPublish !== 'boolean' ||
      (reminderDaysBefore !== null &&
        ![1, 2, 3, 7].includes(reminderDaysBefore)) ||
      !Array.isArray(channels) ||
      channels.some((channel) => !['EMAIL', 'PUSH'].includes(channel)) ||
      new Set(channels).size !== channels.length
    ) {
      throw new BadRequestException(
        'Revisa los canales y la anticipación de los avisos de la encuesta.',
      );
    }
    if (reminderDaysBefore != null && !closesOn)
      throw new BadRequestException(
        'Define una fecha límite para activar el recordatorio.',
      );
    if ((notifyOnPublish || reminderDaysBefore != null) && !channels.length)
      throw new BadRequestException(
        'Selecciona al menos un canal para los avisos de la encuesta.',
      );
    return {
      title,
      description,
      closesOn,
      notifyOnPublish,
      reminderDaysBefore,
      noticeChannels: channels,
      questions: questions as unknown as Prisma.InputJsonValue,
    };
  }
  /** Rechecks current adult account and live family/student links on every request. */
  private async audience(
    tx: Prisma.TransactionClient,
    dojoId: string,
    actorId: string,
    allowManagedRead = false,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${actorId} FOR SHARE`;
    const actor = await tx.user.findUnique({
      where: { id: actorId },
      select: { birthDate: true, accessMode: true },
    });
    if (!actor)
      throw new ForbiddenException('La cuenta ya no está disponible.');
    await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId"=${actorId} FOR SHARE`;
    const ownMembership = await tx.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
      select: { role: true },
    });
    if (ownMembership?.role === 'STUDENT') {
      const states = await loadContinuityEvents(tx, dojoId, [actorId]);
      if (
        studentStateOn(states.get(actorId) ?? [], nowInChile().date) !==
        'WITHDRAWN'
      ) {
        if (!guardianManaged(actor)) return true;
        if (allowManagedRead) return false;
        throw new ForbiddenException(
          'Las encuestas corresponden al apoderado adulto de esta cuenta.',
        );
      }
    }
    if (guardianManaged(actor))
      throw new ForbiddenException(
        'Las encuestas corresponden a adultos con acceso independiente.',
      );
    // Lock family links and memberships against concurrent unlink/transfer.
    await tx.$queryRaw`SELECT g."id" FROM "GuardianLink" g JOIN "DojoMembership" m ON m."userId"=g."studentId" AND m."dojoId"=g."dojoId" WHERE g."guardianId"=${actorId} AND g."dojoId"=${dojoId} AND m."role"='STUDENT' ORDER BY g."id" FOR SHARE OF g,m`;
    const links = await tx.guardianLink.findMany({
      where: {
        guardianId: actorId,
        dojoId,
        student: { dojoMemberships: { some: { dojoId, role: 'STUDENT' } } },
      },
      select: { id: true, studentId: true },
    });
    const states = await loadContinuityEvents(
      tx,
      dojoId,
      links.map((link) => link.studentId),
    );
    if (
      !links.some(
        (link) =>
          studentStateOn(
            states.get(link.studentId) ?? [],
            nowInChile().date,
          ) !== 'WITHDRAWN',
      )
    )
      throw new ForbiddenException(
        'Ya no tienes un alumno vinculado a esta escuela.',
      );
    return true;
  }
  private async find(
    tx: Prisma.TransactionClient,
    dojoId: string,
    id: string,
    lock = false,
  ) {
    if (lock)
      await tx.$queryRaw`SELECT "id" FROM "FamilySurvey" WHERE "id"=${id} AND "dojoId"=${dojoId} FOR UPDATE`;
    const row = await tx.familySurvey.findFirst({
      where: { id, dojoId },
      select: publicFields,
    });
    if (!row) throw new NotFoundException('Encuesta no disponible.');
    return row;
  }

  async board(dojoId: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      await staffAccess(tx, dojoId, actorId, true);
      const select = {
        ...publicFields,
        _count: { select: { responses: true } },
      };
      const current = await tx.familySurvey.findMany({
        where: { dojoId, status: { not: 'ARCHIVED' } },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select,
      });
      const archived = await tx.familySurvey.findMany({
        where: { dojoId, status: 'ARCHIVED' },
        orderBy: { archivedAt: 'desc' },
        take: 100,
        select,
      });
      const archivedTotal = await tx.familySurvey.count({
        where: { dojoId, status: 'ARCHIVED' },
      });
      return {
        privacyNote: PRIVACY_NOTE,
        archivedTotal,
        surveys: [...current, ...archived].map(({ _count, ...row }) => ({
          ...this.summary(row),
          responseCount: _count.responses,
        })),
      };
    });
  }
  async create(dojoId: string, actorId: string, input: SurveyDraftInput) {
    const data = this.clean(input);
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actorId, true);
      if (
        (await tx.familySurvey.count({
          where: { dojoId, status: { not: 'ARCHIVED' } },
        })) >= 100
      )
        throw new BadRequestException(
          'Archiva encuestas antiguas antes de crear otra.',
        );
      const row = await tx.familySurvey.create({
        data: { dojoId, createdById: actorId, ...data },
        select: publicFields,
      });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'family_survey',
        row.id,
        'SURVEY_CREATED',
        'Encuesta creada en borrador.',
      );
      return this.summary(row);
    });
  }
  async update(
    dojoId: string,
    actorId: string,
    id: string,
    input: SurveyDraftInput,
  ) {
    const data = this.clean(input);
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actorId, true);
      const row = await this.find(tx, dojoId, id, true);
      this.expectVersion(row.updatedAt, input.expectedUpdatedAt);
      if (row.status !== 'DRAFT')
        throw new ConflictException(
          'Las preguntas y el plazo quedan fijos al publicar. Crea otra encuesta para cambiarlos.',
        );
      const updated = await tx.familySurvey.update({
        where: { id },
        data: {
          ...data,
          updatedAt: new Date(
            Math.max(Date.now(), row.updatedAt.getTime() + 1),
          ),
        },
        select: publicFields,
      });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'family_survey',
        id,
        'SURVEY_UPDATED',
        'Borrador actualizado.',
      );
      return this.summary(updated);
    });
  }
  async transition(
    dojoId: string,
    actorId: string,
    id: string,
    action: 'PUBLISH' | 'CLOSE' | 'ARCHIVE',
    expectedUpdatedAt: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actorId, true);
      const row = await this.find(tx, dojoId, id, true);
      this.expectVersion(row.updatedAt, expectedUpdatedAt);
      const now = new Date();
      let data: Prisma.FamilySurveyUpdateInput;
      if (action === 'PUBLISH') {
        if (row.status !== 'DRAFT')
          throw new ConflictException('Solo se puede publicar un borrador.');
        if (
          row.closesOn &&
          row.closesOn.toISOString().slice(0, 10) < nowInChile().date
        )
          throw new BadRequestException(
            'El plazo ya terminó. Edita el borrador antes de publicar.',
          );
        data = { status: 'PUBLISHED', publishedAt: now };
      } else if (action === 'CLOSE') {
        if (row.status !== 'PUBLISHED')
          throw new ConflictException(
            'Solo se puede cerrar una encuesta publicada.',
          );
        data = { status: 'CLOSED', closedAt: now };
      } else {
        if (row.status === 'PUBLISHED' && this.open(row))
          throw new ConflictException(
            'Cierra la encuesta antes de archivarla.',
          );
        if (row.status === 'ARCHIVED')
          throw new ConflictException('La encuesta ya está archivada.');
        data = {
          status: 'ARCHIVED',
          archivedAt: now,
          closedAt: row.closedAt ?? now,
        };
      }
      const updated = await tx.familySurvey.update({
        where: { id },
        data: {
          ...data,
          updatedAt: new Date(
            Math.max(Date.now(), row.updatedAt.getTime() + 1),
          ),
        },
        select: publicFields,
      });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'family_survey',
        id,
        `SURVEY_${action}`,
        action === 'PUBLISH'
          ? 'Encuesta publicada; preguntas y condiciones fijadas.'
          : action === 'CLOSE'
            ? 'Encuesta cerrada.'
            : 'Encuesta archivada.',
      );
      if (action === 'PUBLISH')
        await queueSurveyNotices(tx, { ...updated, dojoId }, 'PUBLISHED');
      return this.summary(updated);
    });
  }
  async results(dojoId: string, actorId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await staffAccess(tx, dojoId, actorId, true);
      const row = await this.find(tx, dojoId, id);
      const responses = await tx.familySurveyResponse.findMany({
        where: { surveyId: id },
        select: { answers: true },
        take: MAX_RESPONSES,
        orderBy: { submittedAt: 'asc' },
      });
      const questions = this.questions(row.questions).map((question) => {
        const answers = responses.flatMap((response) => {
          const answer = (
            response.answers as unknown as SurveyAnswerInput[]
          ).find((a) => a.questionId === question.id);
          return answer && (answer.optionId || answer.text) ? [answer] : [];
        });
        const visible = answers.length >= 3;
        return {
          ...question,
          answeredCount: answers.length,
          visible,
          options: question.options.map((option) => ({
            ...option,
            count: visible
              ? answers.filter((a) => a.optionId === option.id).length
              : null,
          })),
          comments:
            question.type === 'TEXT' && visible
              ? answers.map((a) => a.text!).slice(0, 500)
              : [],
        };
      });
      return {
        survey: this.summary(row),
        responseCount: responses.length,
        privacyNote: PRIVACY_NOTE,
        questions,
      };
    });
  }
  async noticeReport(dojoId: string, actorId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await staffAccess(tx, dojoId, actorId, true);
      const survey = await this.find(tx, dojoId, id);
      const counts = await tx.surveyNoticeDispatch.groupBy({
        where: { surveyId: id },
        by: ['kind', 'channel', 'status'],
        _count: { _all: true },
      });
      return {
        notifyOnPublish: survey.notifyOnPublish,
        reminderDaysBefore: survey.reminderDaysBefore,
        noticeChannels: survey.noticeChannels,
        counts: counts.map((row) => ({
          kind: row.kind,
          channel: row.channel,
          status: row.status,
          count: row._count._all,
        })),
      };
    });
  }
  async available(dojoId: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const eligible = await this.audience(tx, dojoId, actorId, true);
      if (!eligible)
        return {
          eligible: false,
          privacyNote:
            'Estas encuestas las responde tu apoderado adulto desde su propia cuenta.',
          surveys: [],
        };
      const rows = await tx.familySurvey.findMany({
        where: { dojoId, status: { in: ['PUBLISHED', 'CLOSED'] } },
        orderBy: { publishedAt: 'desc' },
        take: 100,
        select: {
          ...publicFields,
          responses: { where: { actorId }, select: { submittedAt: true } },
        },
      });
      return {
        eligible: true,
        privacyNote: PRIVACY_NOTE,
        surveys: rows.map(({ responses, ...row }) => ({
          ...this.summary(row),
          submittedAt: responses[0]?.submittedAt ?? null,
        })),
      };
    });
  }
  private cleanAnswers(
    questions: SurveyQuestion[],
    input: SurveyAnswerInput[],
  ) {
    if (
      !Array.isArray(input) ||
      input.length > questions.length ||
      input.some(
        (a) =>
          !a ||
          typeof a !== 'object' ||
          typeof a.questionId !== 'string' ||
          (a.optionId !== undefined && typeof a.optionId !== 'string') ||
          (a.text !== undefined && typeof a.text !== 'string'),
      ) ||
      new Set(input.map((a) => a.questionId)).size !== input.length ||
      input.some((a) => !questions.some((q) => q.id === a.questionId))
    )
      throw new BadRequestException(
        'Las respuestas no corresponden a esta encuesta.',
      );
    const answers: SurveyAnswerInput[] = [];
    for (const question of questions) {
      const answer = input.find((a) => a.questionId === question.id);
      if (question.type === 'CHOICE') {
        if (
          answer?.text ||
          (answer?.optionId &&
            !question.options.some((o) => o.id === answer.optionId))
        )
          throw new BadRequestException(
            'Selecciona una de las alternativas de la pregunta.',
          );
        if (question.required && !answer?.optionId)
          throw new BadRequestException(
            'Responde todas las preguntas obligatorias.',
          );
        if (answer?.optionId)
          answers.push({ questionId: question.id, optionId: answer.optionId });
      } else {
        const text = (answer?.text ?? '').trim();
        if (answer?.optionId || text.length > 500)
          throw new BadRequestException(
            'Los comentarios deben tener hasta 500 caracteres.',
          );
        if (text) answers.push({ questionId: question.id, text });
      }
    }
    if (!answers.length)
      throw new BadRequestException(
        'Contesta al menos una pregunta para enviar la encuesta.',
      );
    return answers;
  }
  async submit(
    dojoId: string,
    actorId: string,
    id: string,
    input: SurveyAnswerInput[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.audience(tx, dojoId, actorId);
      const row = await this.find(tx, dojoId, id, true);
      if (row.status === 'DRAFT' || row.status === 'ARCHIVED')
        throw new NotFoundException('Encuesta no disponible.');
      const answers = this.cleanAnswers(this.questions(row.questions), input);
      const prior = await tx.familySurveyResponse.findUnique({
        where: { surveyId_actorId: { surveyId: id, actorId } },
        select: { answers: true, submittedAt: true },
      });
      if (prior) {
        const canonical = (values: SurveyAnswerInput[]) =>
          JSON.stringify(
            values.map((answer) => [
              answer.questionId,
              answer.optionId ?? null,
              answer.text ?? null,
            ]),
          );
        if (
          canonical(prior.answers as unknown as SurveyAnswerInput[]) !==
          canonical(answers)
        )
          throw new ConflictException(
            'Ya respondiste esta encuesta. Las respuestas enviadas no se pueden editar.',
          );
        return { submittedAt: prior.submittedAt, alreadySubmitted: true };
      }
      if (!this.open(row))
        throw new ConflictException('Esta encuesta ya no recibe respuestas.');
      if (
        (await tx.familySurveyResponse.count({ where: { surveyId: id } })) >=
        MAX_RESPONSES
      )
        throw new ConflictException(
          'Esta encuesta alcanzó su capacidad de respuestas. Informa a tu profesor.',
        );
      const saved = await tx.familySurveyResponse.create({
        data: {
          surveyId: id,
          actorId,
          answers: answers,
        },
        select: { submittedAt: true },
      });
      return { ...saved, alreadySubmitted: false };
    });
  }
}
