import { ExamCallStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { addDays, subDays } from 'date-fns';
import {
  theoryAnswers,
  theoryForNewCall,
  validateTheory,
  type TheoryContent,
} from '../exam-calls/exam-theory.rules';
import type {
  SurveyAnswerInput,
  SurveyQuestion,
} from '../school-management/surveys.service';
import {
  demoDayOffset,
  type DemoSeedContext,
  type DemoSeedDb,
} from './demo.seed-types';

const json = (value: unknown) => value as Prisma.InputJsonValue;

/** Educational examples only: these questions do not define a style's official syllabus. */
function exampleQuestionnaire(): TheoryContent {
  return validateTheory({
    title: 'Ejemplo de evaluación: convivencia y seguridad en el dojo',
    minimumPercent: 80,
    maxAttempts: 3,
    daysToComplete: 28,
    questions: [
      {
        id: randomUUID(),
        text: 'Si sientes dolor durante un ejercicio, ¿qué debes hacer?',
        options: [
          'Detenerte y avisar al instructor antes de continuar.',
          'Ocultarlo para terminar junto al grupo.',
          'Pedir a otro alumno que decida si puedes seguir.',
        ],
        correctIndex: 0,
      },
      {
        id: randomUUID(),
        text: 'Antes de practicar con un compañero, ¿qué ayuda a cuidar a ambos?',
        options: [
          'Aumentar la velocidad sin avisar.',
          'Revisar el espacio y seguir las indicaciones del instructor.',
          'Elegir las técnicas sin escuchar la explicación.',
        ],
        correctIndex: 1,
      },
      {
        id: randomUUID(),
        text: 'Cuando el instructor indica detener el ejercicio, corresponde:',
        options: [
          'Continuar hasta completar una repetición más.',
          'Esperar a que todos los compañeros se detengan primero.',
          'Detenerse y atender la siguiente indicación.',
        ],
        correctIndex: 2,
      },
      {
        id: randomUUID(),
        text: '¿Cómo se prepara un espacio seguro para entrenar?',
        options: [
          'Manteniendo el piso despejado y avisando si hay un desperfecto.',
          'Dejando bolsos al borde de la zona de práctica.',
          'Usando cualquier implemento aunque esté deteriorado.',
        ],
        correctIndex: 0,
      },
      {
        id: randomUUID(),
        text: 'Si un compañero necesita reforzar una técnica, una buena actitud es:',
        options: [
          'Compararlo con quien aprende más rápido.',
          'Tratarlo con respeto y pedir orientación al instructor.',
          'Corregirlo usando más fuerza durante la práctica.',
        ],
        correctIndex: 1,
      },
    ],
  });
}

/** Seeds only the synthetic school supplied by the main demo seeder. */
export async function seedDemoLearning(
  db: DemoSeedDb,
  ctx: DemoSeedContext,
): Promise<void> {
  const { dojoId, professorId, guardianId, grades, now, today } = ctx;
  const byHandle = new Map(
    ctx.students.map((student) => [student.handle, student]),
  );
  const camila = byHandle.get('alumno')!;
  const martin = byHandle.get('martin.soto')!;
  const valentina = byHandle.get('valentina.castro')!;
  const tomas = byHandle.get('tomas.reyes')!;

  await db.dojo.update({
    where: { id: dojoId },
    data: { examTheoryEnabled: true },
  });

  const createQuestionnaire = async (gradeId: string, createdAt: Date) => {
    const content = exampleQuestionnaire();
    await db.examTheoryQuestionnaire.create({
      data: {
        dojoId,
        gradeId,
        version: 1,
        required: true,
        content: json(content),
        createdById: professorId,
        createdAt,
      },
    });
  };

  // The original demo already has Camila's completed exam and promotion. Attach
  // a historical theory result to that call rather than creating another award.
  const historicalCall = await db.examCall.findFirst({
    where: { dojoId, userId: camila.id, status: ExamCallStatus.PASSED },
    orderBy: { calledAt: 'desc' },
    select: { id: true, targetGradeId: true, calledAt: true, resolvedAt: true },
  });
  if (historicalCall?.targetGradeId && historicalCall.resolvedAt) {
    await createQuestionnaire(
      historicalCall.targetGradeId,
      subDays(historicalCall.calledAt, 1),
    );
    const snapshot = await theoryForNewCall(
      db,
      dojoId,
      historicalCall.targetGradeId,
    );
    if (!snapshot)
      throw new Error('Falta el cuestionario histórico de ejemplo');
    await db.examCall.update({
      where: { id: historicalCall.id },
      data: {
        theoryRequired: true,
        theoryDeadline: addDays(
          historicalCall.calledAt,
          snapshot.daysToComplete,
        ),
      },
    });
    const assignment = await db.examTheoryAssignment.create({
      data: {
        callId: historicalCall.id,
        dojoId,
        studentId: camila.id,
        snapshot: json(snapshot),
        createdAt: historicalCall.calledAt,
      },
    });
    const submittedAt = subDays(historicalCall.resolvedAt, 1);
    const answers = theoryAnswers(
      Object.fromEntries(
        snapshot.questions.map((question) => [
          question.id,
          question.correctIndex,
        ]),
      ),
      snapshot,
      true,
    );
    await db.examTheoryAttempt.create({
      data: {
        assignmentId: assignment.id,
        number: 1,
        answers: json(answers),
        score: 100,
        passed: true,
        startedById: camila.id,
        submittedById: camila.id,
        supervised: false,
        createdAt: subDays(submittedAt, 1),
        updatedAt: submittedAt,
        submittedAt,
      },
    });
  }

  for (const [index, student] of [camila, martin].entries()) {
    const targetGradeId = grades[student.grade + 1].id;
    await createQuestionnaire(targetGradeId, subDays(now, 7));
    const snapshot = await theoryForNewCall(db, dojoId, targetGradeId);
    if (!snapshot)
      throw new Error('Falta el cuestionario de ejemplo para la convocatoria');
    const calledAt = subDays(now, 3 - index);
    // Keep at most one pending call per student, including any future fixture
    // changes. Benjamín's existing pending call is deliberately left untouched.
    const pending = await db.examCall.findFirst({
      where: { dojoId, userId: student.id, status: ExamCallStatus.PENDING },
      select: { id: true },
    });
    if (pending)
      throw new Error(
        `La demo ya tiene una convocatoria pendiente para ${student.handle}`,
      );
    const call = await db.examCall.create({
      data: {
        dojoId,
        userId: student.id,
        calledById: professorId,
        targetGradeId,
        status: ExamCallStatus.PENDING,
        calledAt,
        theoryRequired: true,
        theoryDeadline: addDays(calledAt, snapshot.daysToComplete),
        notes:
          'Ejemplo ficticio: cuestionario de convivencia y seguridad. No representa el programa oficial de un estilo.',
      },
    });
    const assignment = await db.examTheoryAssignment.create({
      data: {
        dojoId,
        studentId: student.id,
        callId: call.id,
        snapshot: json(snapshot),
        createdAt: calledAt,
      },
    });
    const answers = theoryAnswers(
      Object.fromEntries(
        snapshot.questions
          .slice(0, 2)
          .map((question) => [question.id, question.correctIndex]),
      ),
      snapshot,
    );
    // An existing draft opens directly in the read-only demo. No mutation,
    // privileged bypass, notification or legal acceptance is needed to view it.
    await db.examTheoryAttempt.create({
      data: {
        assignmentId: assignment.id,
        number: 1,
        answers: json(answers),
        startedById: student.id === martin.id ? guardianId : student.id,
        supervised: false,
        createdAt: addDays(calledAt, 1),
        updatedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      },
    });
  }

  const openQuestions: SurveyQuestion[] = [
    {
      id: randomUUID(),
      type: 'CHOICE',
      required: true,
      title:
        '¿Qué actividad te gustaría encontrar en una próxima clase abierta?',
      options: [
        { id: randomUUID(), label: 'Práctica de técnicas básicas en familia' },
        {
          id: randomUUID(),
          label: 'Demostración de lo aprendido por los alumnos',
        },
        { id: randomUUID(), label: 'Introducción al cuidado del equipamiento' },
      ],
    },
    {
      id: randomUUID(),
      type: 'TEXT',
      required: false,
      title:
        '¿Qué sugerencia general agregarías? No incluyas datos personales o de salud.',
      options: [],
    },
  ];
  const openSurvey = await db.familySurvey.create({
    data: {
      dojoId,
      title: 'Ejemplo: próxima clase abierta para familias',
      description:
        'Encuesta de demostración con una pregunta de alternativas y un comentario opcional. Los datos son ficticios y esta demo no guarda cambios.',
      questions: json(openQuestions),
      status: 'PUBLISHED',
      createdById: professorId,
      createdAt: subDays(now, 4),
      publishedAt: subDays(now, 3),
      closesOn: demoDayOffset(today, 14),
    },
  });
  // Another adult has answered; both the main student and the guardian can
  // still inspect the unanswered questionnaire from their own demo account.
  await db.familySurveyResponse.create({
    data: {
      surveyId: openSurvey.id,
      actorId: valentina.id,
      answers: json([
        {
          questionId: openQuestions[0].id,
          optionId: openQuestions[0].options[0].id,
        },
        {
          questionId: openQuestions[1].id,
          text: 'Sería útil conocer la duración de cada actividad.',
        },
      ] satisfies SurveyAnswerInput[]),
      submittedAt: subDays(now, 1),
    },
  });

  const closedQuestions: SurveyQuestion[] = [
    {
      id: randomUUID(),
      type: 'CHOICE',
      required: true,
      title: '¿Cómo te resultó encontrar los avisos de la escuela?',
      options: [
        { id: randomUUID(), label: 'Fácil' },
        { id: randomUUID(), label: 'Necesité orientación' },
        {
          id: randomUUID(),
          label: 'Prefiero una explicación en la próxima clase',
        },
      ],
    },
    {
      id: randomUUID(),
      type: 'TEXT',
      required: false,
      title: '¿Qué cambio general ayudaría a organizar mejor la semana?',
      options: [],
    },
  ];
  const closedSurvey = await db.familySurvey.create({
    data: {
      dojoId,
      title: 'Ejemplo: comunicación y organización de la escuela',
      description:
        'Encuesta cerrada con respuestas de cuatro cuentas adultas ficticias. El profesor puede consultar los resultados agrupados; se muestran desde tres respuestas por pregunta.',
      questions: json(closedQuestions),
      status: 'CLOSED',
      createdById: professorId,
      createdAt: subDays(now, 28),
      publishedAt: subDays(now, 25),
      closesOn: demoDayOffset(today, -7),
      closedAt: subDays(now, 7),
    },
  });
  const respondents = [
    {
      actorId: guardianId,
      option: 0,
      comment:
        'Publicar la agenda semanal con anticipación ayuda a organizar los traslados.',
    },
    {
      actorId: camila.id,
      option: 0,
      comment:
        'Me sirve que los avisos indiquen claramente la fecha de la actividad.',
    },
    {
      actorId: valentina.id,
      option: 1,
      comment:
        'Una explicación breve del menú al comenzar facilitaría encontrar los documentos.',
    },
    {
      actorId: tomas.id,
      option: 0,
      comment:
        'Mantener el horario actualizado permite planificar la asistencia.',
    },
  ];
  await db.familySurveyResponse.createMany({
    data: respondents.map((respondent, index) => ({
      surveyId: closedSurvey.id,
      actorId: respondent.actorId,
      submittedAt: subDays(now, 15 - index),
      answers: json([
        {
          questionId: closedQuestions[0].id,
          optionId: closedQuestions[0].options[respondent.option].id,
        },
        { questionId: closedQuestions[1].id, text: respondent.comment },
      ] satisfies SurveyAnswerInput[]),
    })),
  });
}
