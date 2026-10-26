import { StockMaintenanceStatus } from '@prisma/client';
import { DEMO_PROFESSOR } from './demo.catalog';
import type { DemoSeedContext, DemoSeedDb } from './demo.seed-types';

const DAY = 86_400_000;
const dateOnly = (value: Date) =>
  new Date(`${value.toISOString().slice(0, 10)}T00:00:00Z`);
const shift = (value: Date, days: number) =>
  new Date(dateOnly(value).getTime() + days * DAY);
const weekday = (value: Date) => value.getUTCDay() || 7;
const nextSlot = (today: Date, day: number) =>
  shift(today, (day - weekday(today) + 7) % 7);

/** Small, valid PDF with only synthetic sample text; never a real certificate or authorization. */
export function sampleDocument(
  kind: 'general' | 'instructor-credential' = 'general',
): Uint8Array<ArrayBuffer> {
  const content =
    kind === 'instructor-credential'
      ? 'BT /F1 18 Tf 48 780 Td (EJEMPLO SIN VALIDEZ - DOJIRAPP) Tj 0 -32 Td /F1 11 Tf (Grado docente ficticio: Shotokan, 3.er dan.) Tj 0 -20 Td (Emisor: entidad ficticia de la demostracion.) Tj 0 -20 Td (No certifica grados, identidad ni habilitacion para ensenar.) Tj 0 -20 Td (Archivo de ejemplo pendiente de revision; sin validez oficial.) Tj ET\n'
      : 'BT /F1 18 Tf 48 780 Td (DOJIRAPP - EJEMPLO) Tj 0 -32 Td /F1 11 Tf (Documento ficticio para recorrer la demostracion.) Tj 0 -20 Td (No acredita identidad, salud ni autorizaciones legales.) Tj ET\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(content, 'ascii')} >>\nstream\n${content}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, 'ascii'));
}

/** Examples only: no service calls, payment operations, dispatches or legal acceptances. */
export async function seedDemoOperations(
  db: DemoSeedDb,
  ctx: DemoSeedContext,
): Promise<void> {
  const {
    dojoId,
    professorId,
    guardianId,
    now,
    period,
    students,
    slots,
    grades,
  } = ctx;
  const today = dateOnly(ctx.today);
  const camila = students.find((s) => s.handle === 'alumno');
  const martin = students.find((s) => s.handle === 'martin.soto');
  const isidora = students.find((s) => s.handle === 'isidora.soto');

  await db.classVacation.create({
    data: {
      dojoId,
      startDate: shift(today, 60),
      endDate: shift(today, 66),
      note: 'Vacaciones de ejemplo. Las clases semanales se reanudan al finalizar este período.',
    },
  });

  const stock = await Promise.all([
    db.stockItem.create({
      data: {
        dojoId,
        name: 'Guantillas de práctica · Ejemplo',
        category: 'Protecciones',
        quantity: 8,
        minimumAvailable: 4,
        maintenanceDate: shift(today, 30),
        note: 'Ejemplo: ocho pares disponibles para las clases supervisadas.',
      },
    }),
    db.stockItem.create({
      data: {
        dojoId,
        name: 'Escudos de golpeo · Ejemplo',
        category: 'Material de clase',
        quantity: 6,
        minimumAvailable: 3,
        maintenanceDate: shift(today, 7),
        note: 'Ejemplo: revisar costuras y asas antes de cada clase.',
      },
    }),
    db.stockItem.create({
      data: {
        dojoId,
        name: 'Piezas de tatami · Ejemplo',
        category: 'Instalaciones',
        quantity: 24,
        minimumAvailable: 20,
        maintenanceDate: shift(today, -2),
        note: 'Ejemplo: limpieza y revisión de encajes programadas.',
      },
    }),
  ]);
  await db.stockMovement.createMany({
    data: stock.map((item) => ({
      itemId: item.id,
      actorId: professorId,
      kind: 'INITIAL',
      quantity: item.quantity,
      note: 'Ejemplo: registro inicial del inventario ficticio.',
      createdAt: shift(today, -14),
    })),
  });
  if (camila) {
    const loan = await db.stockLoan.create({
      data: {
        itemId: stock[0].id,
        studentId: camila.id,
        quantity: 2,
        returned: 1,
        dueDate: shift(today, -1),
        createdById: professorId,
        createdAt: shift(today, -7),
      },
    });
    await db.stockMovement.createMany({
      data: [
        {
          itemId: stock[0].id,
          loanId: loan.id,
          actorId: professorId,
          kind: 'LOAN',
          quantity: 2,
          note: 'Ejemplo: préstamo para práctica supervisada.',
          createdAt: shift(today, -7),
        },
        {
          itemId: stock[0].id,
          loanId: loan.id,
          actorId: professorId,
          kind: 'RETURN',
          quantity: 1,
          note: 'Ejemplo: devolución parcial; queda un par pendiente.',
          createdAt: shift(today, -2),
        },
      ],
    });
  }
  if (martin) {
    const loan = await db.stockLoan.create({
      data: {
        itemId: stock[1].id,
        studentId: martin.id,
        quantity: 1,
        dueDate: shift(today, 7),
        createdById: professorId,
        createdAt: shift(today, -3),
      },
    });
    await db.stockMovement.create({
      data: {
        itemId: stock[1].id,
        loanId: loan.id,
        actorId: professorId,
        kind: 'LOAN',
        quantity: 1,
        note: 'Ejemplo: material entregado a la familia para la actividad del dojo.',
        createdAt: shift(today, -3),
      },
    });
  }

  const maintenanceExamples = [
    {
      item: stock[2],
      title: 'Revisar encajes del tatami · Ejemplo',
      status: StockMaintenanceStatus.OPEN,
      description:
        'Ejemplo: separar una pieza con borde gastado y revisar el encaje antes de volver a usarla.',
      costClp: 0,
      reviewDate: shift(today, 1),
      daysAgo: 2,
      note: 'Ejemplo: revisión pendiente; material identificado para el responsable.',
    },
    {
      item: stock[1],
      title: 'Reparar asa del escudo · Ejemplo',
      status: StockMaintenanceStatus.IN_PROGRESS,
      description:
        'Ejemplo: una unidad está apartada de la práctica mientras se refuerza la costura del asa.',
      costClp: 12000,
      reviewDate: shift(today, 3),
      daysAgo: 5,
      note: 'Ejemplo: reparación en curso y revisión final programada.',
    },
    {
      item: stock[0],
      title: 'Renovar cierre de guantilla · Ejemplo',
      status: StockMaintenanceStatus.RESOLVED,
      description:
        'Ejemplo: cierre reemplazado y material revisado por el equipo docente.',
      costClp: 8000,
      reviewDate: null,
      daysAgo: 10,
      note: 'Ejemplo: revisión completada; material apto para volver a clase.',
    },
  ];
  for (const example of maintenanceExamples) {
    const createdAt = shift(today, -example.daysAgo);
    await db.stockMaintenance.create({
      data: {
        dojoId,
        itemId: example.item.id,
        title: example.title,
        description: example.description,
        status: example.status,
        costClp: example.costClp,
        reviewDate: example.reviewDate,
        assignedToId: professorId,
        createdById: professorId,
        createdAt,
        history: {
          create: [
            {
              actorId: professorId,
              actorName: DEMO_PROFESSOR.name,
              action: 'CREATED',
              note: 'Ejemplo: incidencia registrada.',
              createdAt,
              changes: {
                title: { from: null, to: example.title },
                status: { from: null, to: 'OPEN' },
              },
            },
            ...(example.status === 'OPEN'
              ? []
              : [
                  {
                    actorId: professorId,
                    actorName: DEMO_PROFESSOR.name,
                    action: 'STATUS_CHANGED',
                    note: example.note,
                    createdAt: shift(today, -1),
                    changes: {
                      status: { from: 'OPEN', to: example.status },
                      costClp: { from: 0, to: example.costClp },
                    },
                  },
                ]),
          ],
        },
      },
    });
  }

  const nextMonth = new Date(`${period}-01T00:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  for (const month of [period, nextMonth.toISOString().slice(0, 7)]) {
    await db.budgetLine.createMany({
      data: [
        {
          dojoId,
          month,
          kind: 'INCOME',
          category: 'mensualidad',
          plannedCents: 360000,
          note: 'Ejemplo: mensualidades esperadas.',
        },
        {
          dojoId,
          month,
          kind: 'INCOME',
          category: 'examen',
          plannedCents: 60000,
          note: 'Ejemplo: actividades de evaluación previstas.',
        },
        {
          dojoId,
          month,
          kind: 'EXPENSE',
          category: 'arriendo',
          plannedCents: 180000,
          note: 'Ejemplo: arriendo del espacio de práctica.',
        },
        {
          dojoId,
          month,
          kind: 'EXPENSE',
          category: 'servicios',
          plannedCents: 30000,
          note: 'Ejemplo: servicios mensuales.',
        },
        {
          dojoId,
          month,
          kind: 'EXPENSE',
          category: 'material',
          plannedCents: 45000,
          note: 'Ejemplo: reposición y cuidado del material.',
        },
      ],
    });
  }

  const adultPlan = await db.lessonPlan.create({
    data: {
      dojoId,
      createdById: professorId,
      title: 'Base técnica y control · Ejemplo',
      focus:
        'Ejemplo: coordinar desplazamiento, guardia y ejecución con control.',
      blocks: [
        {
          kind: 'WARMUP',
          minutes: 15,
          notes: 'Movilidad y activación gradual.',
        },
        {
          kind: 'KIHON',
          minutes: 25,
          notes: 'Posturas, cambios de dirección y técnica básica.',
        },
        {
          kind: 'KATA',
          minutes: 20,
          notes: 'Secuencias por grado y corrección individual.',
        },
        {
          kind: 'KUMITE',
          minutes: 20,
          notes: 'Ejercicios pactados con distancia y control.',
        },
        {
          kind: 'CLOSING',
          minutes: 10,
          notes: 'Vuelta a la calma y objetivos de la próxima clase.',
        },
      ],
    },
  });
  const childrenPlan = await db.lessonPlan.create({
    data: {
      dojoId,
      createdById: professorId,
      title: 'Equilibrio y coordinación infantil · Ejemplo',
      focus:
        'Ejemplo: aprender movimientos básicos con consignas simples y ejercicios por parejas.',
      blocks: [
        {
          kind: 'WARMUP',
          minutes: 10,
          notes: 'Movilidad mediante juegos guiados.',
        },
        {
          kind: 'GAMES',
          minutes: 10,
          notes: 'Circuito de equilibrio respetando turnos.',
        },
        {
          kind: 'KIHON',
          minutes: 20,
          notes: 'Postura y técnicas básicas sin contacto.',
        },
        {
          kind: 'KATA',
          minutes: 15,
          notes: 'Secuencias cortas adaptadas al grado.',
        },
        {
          kind: 'CLOSING',
          minutes: 5,
          notes: 'Respiración, saludo y reconocimiento del esfuerzo.',
        },
      ],
    },
  });
  const cycleSlot = slots.find((s) => s.key === 'ninos-mar') ?? slots[0];
  if (cycleSlot) {
    const plan = cycleSlot.kids ? childrenPlan : adultPlan;
    const firstDate = shift(nextSlot(today, cycleSlot.weekday), -7);
    const weeks = [
      {
        focus: 'Ejemplo: postura, equilibrio y reglas del trabajo por parejas.',
        planId: plan.id,
      },
      {
        focus: 'Ejemplo: desplazamientos y técnicas básicas coordinadas.',
        planId: plan.id,
      },
      {
        focus: 'Ejemplo: secuencias de kata con ritmo y orientación.',
        planId: plan.id,
      },
      {
        focus: 'Ejemplo: repaso y observación individual de los avances.',
        planId: plan.id,
      },
    ];
    await db.trainingCycle.create({
      data: {
        dojoId,
        title: 'Cuatro semanas de fundamentos · Ejemplo',
        objective:
          'Ejemplo: mejorar coordinación, control y autonomía de forma gradual.',
        startDate: firstDate,
        endDate: shift(firstDate, 21),
        sessions: {
          create: weeks.map((week, index) => ({
            slotId: cycleSlot.id,
            date: shift(firstDate, index * 7),
            ...week,
            completedAt: index === 0 ? shift(today, -1) : null,
            note:
              index === 0
                ? 'Ejemplo: sesión realizada; continuar reforzando la postura.'
                : '',
          })),
        },
      },
    });
    await db.cycleTemplate.create({
      data: {
        dojoId,
        title: 'Fundamentos por etapas · Ejemplo',
        audience: cycleSlot.kids ? 'Grupo infantil' : 'Grupo general',
        objective:
          'Ejemplo: una base reutilizable para preparar cuatro semanas de clases.',
        weeks,
      },
    });
    await db.classPlanDay.createMany({
      data: weeks.map((week, index) => ({
        dojoId,
        slotId: cycleSlot.id,
        date: shift(firstDate, index * 7),
        planId: week.planId,
      })),
    });
  }
  for (const slot of slots.filter((s) => s.id !== cycleSlot?.id)) {
    await db.classPlanDay.create({
      data: {
        dojoId,
        slotId: slot.id,
        date: nextSlot(today, slot.weekday),
        planId: slot.kids ? childrenPlan.id : adultPlan.id,
      },
    });
  }

  const from = new Date(`${period}-01T00:00:00Z`);
  const until = new Date(from);
  until.setUTCMonth(until.getUTCMonth() + 1);
  for (const student of [camila, martin, isidora]) {
    if (!student) continue;
    const [attendance, promotions, currentGrade] = await Promise.all([
      db.attendance.findMany({
        where: { dojoId, userId: student.id, date: { gte: from, lt: until } },
        select: { present: true, late: true },
      }),
      db.gradePromotion.findMany({
        where: {
          dojoId,
          userId: student.id,
          promotedAt: { gte: from, lt: until },
        },
        select: { promotedAt: true, toGrade: { select: { name: true } } },
        orderBy: { promotedAt: 'asc' },
      }),
      db.studentGrade.findUnique({
        where: { userId_dojoId: { userId: student.id, dojoId } },
        select: { gradeId: true, createdAt: true },
      }),
    ]);
    await db.studentFamilyReport.create({
      data: {
        dojoId,
        studentId: student.id,
        period,
        authorId: professorId,
        summary: student.kids
          ? 'Ejemplo: participa con entusiasmo, respeta los turnos y mejora su coordinación. Seguiremos practicando las posturas con consignas breves.'
          : 'Ejemplo: mantiene una práctica constante y muestra mayor control en las secuencias técnicas. Destaca su disposición para apoyar a sus compañeros.',
        goals:
          'Ejemplo: afianzar la postura, practicar la secuencia indicada por el profesor y mantener la asistencia acordada.',
        snapshot: {
          recorded: attendance.length,
          present: attendance.filter((a) => a.present).length,
          late: attendance.filter((a) => a.present && a.late).length,
          promotions: promotions.map((p) => ({
            date: p.promotedAt.toISOString().slice(0, 10),
            grade: p.toGrade.name,
          })),
          capturedAt: now.toISOString(),
        },
        publishedAt: now,
        noticePending: false,
        noticeVersion: 0,
      },
    });
    await db.learningGoal.create({
      data: {
        dojoId,
        studentId: student.id,
        title: 'Mantener una postura estable · Ejemplo',
        description:
          'Ejemplo: completar la secuencia del grado con equilibrio y orientación, ajustada por el profesor.',
        dueDate: shift(today, 21),
        status: 'ACTIVE',
        createdAt: shift(today, -14),
        reviews: {
          create: [
            {
              actorId: professorId,
              status: 'ACTIVE',
              note: 'Ejemplo: objetivo acordado para las próximas clases.',
              createdAt: shift(today, -14),
            },
            {
              actorId: professorId,
              status: 'ACTIVE',
              note: 'Ejemplo: se observa mayor equilibrio; continuar trabajando los cambios de dirección.',
              createdAt: shift(today, -2),
            },
          ],
        },
      },
    });
    await db.learningGoal.create({
      data: {
        dojoId,
        studentId: student.id,
        title: 'Reconocer las reglas del dojo · Ejemplo',
        description:
          'Ejemplo: conocer el saludo, respetar los turnos y cuidar el material compartido.',
        status: 'ACHIEVED',
        createdAt: shift(today, -28),
        reviews: {
          create: {
            actorId: professorId,
            status: 'ACHIEVED',
            note: 'Ejemplo: aplica las reglas con autonomía y ayuda a mantener el orden.',
            createdAt: shift(today, -7),
          },
        },
      },
    });
    const gradeIndex = currentGrade
      ? grades.findIndex((g) => g.id === currentGrade.gradeId)
      : -1;
    const target = gradeIndex >= 0 ? grades[gradeIndex + 1] : null;
    if (currentGrade && target) {
      const lastPromotion = await db.gradePromotion.findFirst({
        where: { dojoId, userId: student.id, toGradeId: currentGrade.gradeId },
        orderBy: { promotedAt: 'desc' },
        select: { promotedAt: true },
      });
      await db.examReadiness.create({
        data: {
          dojoId,
          studentId: student.id,
          gradeId: target.id,
          gradeSince: (
            lastPromotion?.promotedAt ?? currentGrade.createdAt
          ).toISOString(),
          checks:
            student.handle === 'isidora.soto'
              ? ['BASICS', 'CONDUCT']
              : ['BASICS', 'FORMS', 'CONDUCT'],
          note: 'Ejemplo: preparación en curso. La revisión técnica no reemplaza los requisitos ni la decisión del profesor.',
          updatedById: professorId,
        },
      });
    }
  }

  for (const example of [
    {
      handle: 'catalina.navarro',
      status: 'OPEN',
      days: 2,
      action:
        'Ejemplo: coordinar una conversación para conocer su disponibilidad y facilitar el regreso.',
      outcome: null,
    },
    {
      handle: 'tomas.reyes',
      status: 'WATCHING',
      days: 7,
      action:
        'Ejemplo: revisar la asistencia después del ajuste de horario acordado.',
      outcome: null,
    },
    {
      handle: 'matias.perez',
      status: 'RESOLVED',
      days: 0,
      action: 'Ejemplo: retomó las clases del grupo y se cerró el seguimiento.',
      outcome: 'RETURNED',
    },
  ]) {
    const student = students.find((s) => s.handle === example.handle);
    if (!student) continue;
    await db.careCase.create({
      data: {
        dojoId,
        studentId: student.id,
        status: example.status,
        ownerId: professorId,
        nextContactDate:
          example.status === 'RESOLVED' ? null : shift(today, example.days),
        actionNote: example.action,
        outcome: example.outcome,
      },
    });
    await db.studentFollowUp.create({
      data: {
        dojoId,
        userId: student.id,
        contactedById: professorId,
        note: 'Ejemplo: contacto ficticio registrado para mostrar el historial del seguimiento.',
        contactedAt: shift(today, -3),
      },
    });
  }

  const contactRequirement = await db.enrollmentRequirement.create({
    data: {
      dojoId,
      title: 'Ficha de contacto · Ejemplo',
      required: true,
      expiryRequired: false,
      forStudents: true,
    },
  });
  const activityRequirement = await db.enrollmentRequirement.create({
    data: {
      dojoId,
      title: 'Comprobante de actividad · Ejemplo',
      required: false,
      expiryRequired: true,
      forStudents: true,
    },
  });
  const bytes = sampleDocument();
  for (const student of [camila, martin, isidora]) {
    if (!student) continue;
    const pending = student.handle === 'isidora.soto';
    await db.studentDocument.create({
      data: {
        dojoId,
        studentId: student.id,
        requirementId: contactRequirement.id,
        name: 'ficha-contacto-ejemplo.pdf',
        mime: 'application/pdf',
        size: bytes.byteLength,
        bytes,
        status: pending ? 'PENDING' : 'ACCEPTED',
        uploadedById: student.kids ? guardianId : student.id,
        reviewedById: pending ? null : professorId,
        reviewNote: pending ? null : 'Ejemplo: documento ficticio revisado.',
        createdAt: shift(today, -5),
      },
    });
    if (student.handle !== 'isidora.soto') {
      await db.studentDocument.create({
        data: {
          dojoId,
          studentId: student.id,
          requirementId: activityRequirement.id,
          name: 'comprobante-actividad-ejemplo.pdf',
          mime: 'application/pdf',
          size: bytes.byteLength,
          bytes,
          validUntil: shift(today, student.kids ? -3 : 20),
          status: 'ACCEPTED',
          uploadedById: student.kids ? guardianId : student.id,
          reviewedById: professorId,
          reviewNote:
            'Ejemplo: versión ficticia para mostrar vigencia y renovación.',
          createdAt: shift(today, -35),
        },
      });
    }
  }

  const fromSlot = slots.find((s) => s.key === 'ninos-mar');
  const toSlot = slots.find((s) => s.key === 'ninos-jue');
  if (martin && fromSlot && toSlot) {
    const [source, target] = await Promise.all([
      db.classSlot.findUnique({
        where: { id: fromSlot.id },
        select: { rosterConfigured: true, studentIds: true },
      }),
      db.classSlot.findUnique({
        where: { id: toSlot.id },
        select: { rosterConfigured: true, studentIds: true },
      }),
    ]);
    if (
      source &&
      target &&
      source.rosterConfigured &&
      target.rosterConfigured &&
      source.studentIds.includes(martin.id) &&
      !target.studentIds.includes(martin.id)
    ) {
      await db.groupChangeRequest.create({
        data: {
          dojoId,
          studentId: martin.id,
          requestedById: guardianId,
          fromSlotId: fromSlot.id,
          toSlotId: toSlot.id,
          reason:
            'Ejemplo: la familia solicita cambiar del martes al jueves por disponibilidad de horario.',
          status: 'PENDING',
        },
      });
    }
  }
  const members = await db.dojoMembership.findMany({
    where: { dojoId, role: 'STUDENT' },
    select: { userId: true },
  });
  await db.schoolAnnouncement.create({
    data: {
      dojoId,
      publishedById: professorId,
      title: 'Preparación de la próxima clase · Ejemplo',
      body: 'Este es un comunicado ficticio de la escuela de ejemplo. Recuerda revisar el horario, llevar agua y asistir con la ropa de práctica indicada por tu profesor. En Gestiones puedes consultar documentos y pagos; en Progreso encontrarás objetivos e informes.',
      publishedAt: shift(today, -2),
      receipts: {
        create: [
          ...members.map((member, index) => ({
            userId: member.userId,
            audienceRole: 'STUDENT',
            readAt: index % 2 ? shift(today, -1) : null,
          })),
          { userId: guardianId, audienceRole: 'GUARDIAN', readAt: null },
        ],
      },
    },
  });
}
