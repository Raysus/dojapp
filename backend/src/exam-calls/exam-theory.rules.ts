import { BadRequestException } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';

export type TheoryQuestion = {
  id: string;
  text: string;
  options: string[];
  correctIndex: number;
};
export type TheoryContent = {
  title: string;
  minimumPercent: number;
  maxAttempts: number;
  daysToComplete: number;
  questions: TheoryQuestion[];
  randomizeQuestions?: boolean;
  randomizeOptions?: boolean;
  questionCount?: number;
};
function text(value: unknown, max: number) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw new BadRequestException(
      `Completa los textos y respeta el máximo de ${max} caracteres`,
    );
  return value.trim();
}
function integer(value: unknown, min: number, max: number, label: string) {
  if (!Number.isInteger(value) || Number(value) < min || Number(value) > max)
    throw new BadRequestException(
      `${label}: elige un número entero entre ${min} y ${max}`,
    );
  return Number(value);
}
export function validateTheory(value: unknown): TheoryContent {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Cuestionario inválido');
  const v = value as Record<string, unknown>;
  if (
    !Array.isArray(v.questions) ||
    v.questions.length < 1 ||
    v.questions.length > 100
  )
    throw new BadRequestException('Agrega entre 1 y 100 preguntas');
  const ids = new Set<string>();
  const questions = v.questions.map((raw): TheoryQuestion => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
      throw new BadRequestException('Pregunta inválida');
    const q = raw as Record<string, unknown>;
    const id = q.id === undefined ? randomUUID() : text(q.id, 80);
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      )
    )
      throw new BadRequestException('Identificador de pregunta inválido');
    if (ids.has(id)) throw new BadRequestException('Hay preguntas duplicadas');
    ids.add(id);
    if (
      !Array.isArray(q.options) ||
      q.options.length < 2 ||
      q.options.length > 6
    )
      throw new BadRequestException(
        'Cada pregunta debe tener entre 2 y 6 alternativas',
      );
    const options = q.options.map((o) => text(o, 500));
    if (
      new Set(options.map((o) => o.toLocaleLowerCase())).size !== options.length
    )
      throw new BadRequestException(
        'Las alternativas de una pregunta deben ser diferentes',
      );
    return {
      id,
      text: text(q.text, 1000),
      options,
      correctIndex: integer(
        q.correctIndex,
        0,
        options.length - 1,
        'Respuesta correcta',
      ),
    };
  });
  for (const key of ['randomizeQuestions', 'randomizeOptions'])
    if (v[key] !== undefined && typeof v[key] !== 'boolean')
      throw new BadRequestException(
        'La configuración de variantes debe ser verdadera o falsa.',
      );
  const variants = {
    ...(v.randomizeQuestions !== undefined
      ? { randomizeQuestions: v.randomizeQuestions as boolean }
      : {}),
    ...(v.randomizeOptions !== undefined
      ? { randomizeOptions: v.randomizeOptions as boolean }
      : {}),
    ...(v.questionCount !== undefined
      ? {
          questionCount: integer(
            v.questionCount,
            1,
            questions.length,
            'Preguntas por alumno',
          ),
        }
      : {}),
  };
  return {
    title: text(v.title, 150),
    minimumPercent: integer(v.minimumPercent, 1, 100, 'Porcentaje mínimo'),
    maxAttempts: integer(v.maxAttempts, 1, 10, 'Intentos'),
    daysToComplete: integer(v.daysToComplete, 1, 365, 'Plazo en días'),
    questions,
    ...variants,
  };
}
export function theoryAnswers(
  value: unknown,
  content: TheoryContent,
  complete = false,
) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Respuestas inválidas');
  const answers: Record<string, number> = Object.create(null) as Record<
    string,
    number
  >;
  const all = new Map(content.questions.map((q) => [q.id, q]));
  for (const [id, choice] of Object.entries(value)) {
    const q = all.get(id);
    if (!q)
      throw new BadRequestException(
        'La respuesta no pertenece a este cuestionario',
      );
    answers[id] = integer(choice, 0, q.options.length - 1, 'Alternativa');
  }
  if (complete && Object.keys(answers).length !== content.questions.length)
    throw new BadRequestException(
      'Responde todas las preguntas antes de entregar',
    );
  return answers;
}
export async function theoryForNewCall(
  tx: Prisma.TransactionClient,
  dojoId: string,
  gradeId: string | null,
) {
  const dojo = await tx.dojo.findUniqueOrThrow({
    where: { id: dojoId },
    select: { examTheoryEnabled: true },
  });
  if (!dojo.examTheoryEnabled || !gradeId) return null;
  const latest = await tx.examTheoryQuestionnaire.findFirst({
    where: { dojoId, gradeId },
    orderBy: { version: 'desc' },
  });
  if (!latest?.required) return null;
  const content = validateTheory(latest.content);
  return {
    questionnaireId: latest.id,
    version: latest.version,
    ...personalizeTheory(content),
  };
}
export async function assertTheoryPassed(
  tx: Prisma.TransactionClient,
  callId: string,
  required: boolean,
) {
  if (!required) return;
  const assignment = await tx.examTheoryAssignment.findUnique({
    where: { callId },
    select: { id: true },
  });
  const passed =
    assignment &&
    (await tx.examTheoryAttempt.findFirst({
      where: {
        assignmentId: assignment.id,
        passed: true,
        submittedAt: { not: null },
      },
      select: { id: true },
    }));
  if (!passed)
    throw new BadRequestException(
      'El alumno debe aprobar la evaluación teórica de esta convocatoria antes de confirmar el ascenso',
    );
}

/** Generated once per call. Reads, retries and grading use the stored snapshot. */
export function personalizeTheory(
  content: TheoryContent,
  choose: (max: number) => number = (max) => randomInt(max),
): TheoryContent {
  const shuffle = <T>(values: T[]) => {
    const rows = [...values];
    for (let i = rows.length - 1; i > 0; i--) {
      const j = choose(i + 1);
      [rows[i], rows[j]] = [rows[j], rows[i]];
    }
    return rows;
  };
  const questions = (
    content.randomizeQuestions ||
    (content.questionCount ?? content.questions.length) <
      content.questions.length
      ? shuffle(content.questions)
      : content.questions
  )
    .slice(0, content.questionCount ?? content.questions.length)
    .map((question) => {
      if (!content.randomizeOptions)
        return { ...question, options: [...question.options] };
      const options = shuffle(
        question.options.map((text, index) => ({ text, index })),
      );
      return {
        ...question,
        options: options.map((o) => o.text),
        correctIndex: options.findIndex(
          (o) => o.index === question.correctIndex,
        ),
      };
    });
  return { ...content, questions };
}
