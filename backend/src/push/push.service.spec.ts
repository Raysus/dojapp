import { matching } from '../../test/matchers';
import { Prisma } from '@prisma/client';
import webpush from 'web-push';
import { sendFcm } from './push.fcm';
import { isKnownPushService, PushService } from './push.service';

describe('isKnownPushService', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://wns2-by3p.notify.windows.com/w/?token=abc',
  ])('accepts %s', (endpoint) =>
    expect(isKnownPushService(endpoint)).toBe(true),
  );

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com:8443/x',
    'https://evilfcm.googleapis.com.attacker.cl/x',
    'https://169.254.169.254/latest/meta-data',
    'https://internal.dojirapp.cl/x',
    'not a url',
  ])('rejects %s', (endpoint) =>
    expect(isKnownPushService(endpoint)).toBe(false),
  );
});

jest.mock('web-push', () => ({
  __esModule: true,
  default: {
    setVapidDetails: jest.fn(),
    sendNotification: jest.fn(),
    generateVAPIDKeys: jest.fn(() => ({
      publicKey: 'pub',
      privateKey: 'priv',
    })),
  },
}));

jest.mock('./push.fcm', () => ({
  sendFcm: jest.fn().mockResolvedValue('sent'),
}));

describe('PushService', () => {
  const keys = webpush.generateVAPIDKeys();
  const prisma = {
    pushPreference: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    pushDevice: {
      findMany: jest.fn(),
      count: jest.fn(),
      upsert: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
    pushDelivery: {
      create: jest.fn(),
      delete: jest.fn().mockResolvedValue({}),
    },
    pushVapidKey: { findUnique: jest.fn(), create: jest.fn() },
    dojo: { findUnique: jest.fn() },
    dojoEvent: { findMany: jest.fn() },
    classSlot: { findMany: jest.fn() },
    classException: { findMany: jest.fn() },
    studentContinuityRecord: { findMany: jest.fn() },
    classVacation: { findMany: jest.fn(), findFirst: jest.fn() },
    absenceNotice: { findMany: jest.fn() },
    dojoMembership: { findMany: jest.fn() },
    ledgerEntry: { findMany: jest.fn() },
    guardianLink: { findMany: jest.fn() },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.classSlot.findMany.mockResolvedValue([]);
    prisma.classException.findMany.mockResolvedValue([]);
    prisma.classVacation.findMany.mockResolvedValue([]);
    prisma.studentContinuityRecord.findMany.mockResolvedValue([]);
    prisma.classVacation.findFirst.mockResolvedValue(null);
    prisma.absenceNotice.findMany.mockResolvedValue([]);
    process.env.VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.VAPID_PRIVATE_KEY = keys.privateKey;
    prisma.pushDelivery.create.mockResolvedValue({ id: 'delivery' });
    prisma.pushDevice.findMany.mockResolvedValue([
      {
        userId: 'student-1',
        endpoint: 'https://push.example/1',
        p256dh: 'k',
        auth: 'a',
      },
    ]);
    prisma.pushPreference.findUnique.mockResolvedValue(null);
    prisma.pushPreference.findMany.mockResolvedValue([]);
    prisma.guardianLink.findMany.mockResolvedValue([]);
    prisma.dojo.findUnique.mockResolvedValue({ name: 'Hombu' });
    (webpush.sendNotification as jest.Mock).mockResolvedValue({});
  });

  function service() {
    return new PushService(prisma as never);
  }

  it('sends an exam notice once', async () => {
    const calledAt = new Date('2026-09-29T15:00:00.000Z');
    await service().notifyExamCalled({
      id: 'call-1',
      userId: 'student-1',
      dojoId: 'dojo-1',
      calledAt,
      notes: null,
      targetGrade: { name: '1er kyu' },
    });

    expect(webpush.sendNotification).toHaveBeenCalledWith(
      matching.objectContaining({ endpoint: 'https://push.example/1' }),
      matching.stringContaining('Te llamaron a examen'),
    );
    expect(prisma.pushDelivery.create).toHaveBeenCalledWith({
      data: {
        dedupeKey: `exam:call-1:${calledAt.toISOString()}`,
        userId: 'student-1',
      },
    });
  });

  it('does not send again for the same call', async () => {
    prisma.pushDelivery.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: '6.19.2',
      }),
    );

    await service().notifyExamCalled({
      id: 'call-1',
      userId: 'student-1',
      dojoId: 'dojo-1',
      calledAt: new Date('2026-09-29T15:00:00.000Z'),
      notes: null,
      targetGrade: null,
    });

    expect(webpush.sendNotification).not.toHaveBeenCalled();
  });

  it('sends an exam notice through Firebase when the phone registered a token', async () => {
    prisma.pushDevice.findMany.mockResolvedValue([
      {
        userId: 'student-1',
        endpoint: 'fcm-token',
        p256dh: '-',
        auth: '-',
        kind: 'fcm',
      },
    ]);

    await service().notifyExamCalled({
      id: 'call-fcm',
      userId: 'student-1',
      dojoId: 'dojo-1',
      calledAt: new Date('2026-09-29T17:00:00.000Z'),
      notes: null,
      targetGrade: null,
    });

    expect(sendFcm).toHaveBeenCalledWith(
      'fcm-token',
      matching.objectContaining({ url: '/student#examen' }),
    );
    expect(webpush.sendNotification).not.toHaveBeenCalled();
  });

  it('drops a subscription the browser already revoked', async () => {
    const gone = Object.assign(new Error('gone'), { statusCode: 410 });
    (webpush.sendNotification as jest.Mock).mockRejectedValue(gone);

    await service().notifyExamCalled({
      id: 'call-2',
      userId: 'student-1',
      dojoId: 'dojo-1',
      calledAt: new Date('2026-09-29T16:00:00.000Z'),
      notes: null,
      targetGrade: null,
    });

    expect(prisma.pushDevice.delete).toHaveBeenCalledWith({
      where: { endpoint: 'https://push.example/1' },
    });
    expect(prisma.pushDelivery.delete).toHaveBeenCalled();
  });

  it('skips the exam when the person turned it off', async () => {
    prisma.pushPreference.findMany.mockResolvedValue([
      { userId: 'student-1', classOn: true, examOn: false, feeOn: true },
    ]);

    await service().notifyExamCalled({
      id: 'call-3',
      userId: 'student-1',
      dojoId: 'dojo-1',
      calledAt: new Date(),
      notes: null,
      targetGrade: null,
    });

    expect(webpush.sendNotification).not.toHaveBeenCalled();
  });

  it('also tells the guardians, pointing them to the family page', async () => {
    const calledAt = new Date('2026-09-29T18:00:00.000Z');
    prisma.guardianLink.findMany.mockResolvedValue([
      { guardianId: 'mom', student: { name: 'Ana Pérez' } },
    ]);
    prisma.pushDevice.findMany.mockResolvedValue([
      {
        userId: 'student-1',
        endpoint: 'https://push.example/1',
        p256dh: 'k',
        auth: 'a',
      },
      {
        userId: 'mom',
        endpoint: 'https://push.example/mom',
        p256dh: 'k',
        auth: 'a',
      },
    ]);

    await service().notifyExamCalled({
      id: 'call-4',
      userId: 'student-1',
      dojoId: 'dojo-1',
      calledAt,
      notes: null,
      targetGrade: { name: '8° kyu' },
    });

    expect(webpush.sendNotification).toHaveBeenCalledTimes(2);
    const [, payload] = jest.mocked(webpush.sendNotification).mock.calls[1];
    expect(JSON.parse(String(payload)) as unknown).toMatchObject({
      title: 'Llamaron a examen a Ana',
      url: '/familia?hijo=student-1&dojo=dojo-1&ver=progreso',
    });
    expect(prisma.pushDelivery.create).toHaveBeenCalledWith({
      data: {
        dedupeKey: `exam:call-4:${calledAt.toISOString()}:mom`,
        userId: 'mom',
      },
    });
  });

  describe('monthly fee reminders', () => {
    /** 09:00 in Santiago on 4 Oct 2026 (UTC-3). */
    const nineAm = new Date('2026-10-04T12:00:00.000Z');
    const due = (
      id: string,
      studentId: string,
      name: string,
      dueOn = '2026-10-05',
    ) => ({
      id,
      dojoId: 'dojo-1',
      title: `Mensualidad octubre 2026 · ${name}`,
      category: 'mensualidad',
      dueOn: new Date(`${dueOn}T00:00:00.000Z`),
      studentId,
      period: '2026-10',
      amountCents: 25000,
      dojo: { name: 'Hombu' },
      student: { name },
    });

    beforeEach(() => {
      prisma.dojoMembership.findMany.mockResolvedValue([
        { userId: 'sensei', dojoId: 'dojo-1' },
      ]);
      prisma.guardianLink.findMany.mockResolvedValue([
        { guardianId: 'mom', studentId: 'kid', dojoId: 'dojo-1' },
      ]);
      prisma.pushDevice.findMany.mockResolvedValue([
        {
          userId: 'kid',
          endpoint: 'https://push.example/kid',
          p256dh: 'k',
          auth: 'a',
        },
        {
          userId: 'mom',
          endpoint: 'https://push.example/mom',
          p256dh: 'k',
          auth: 'a',
        },
        {
          userId: 'adult',
          endpoint: 'https://push.example/adult',
          p256dh: 'k',
          auth: 'a',
        },
        {
          userId: 'sensei',
          endpoint: 'https://push.example/sensei',
          p256dh: 'k',
          auth: 'a',
        },
      ]);
    });

    const payloads = () =>
      jest
        .mocked(webpush.sendNotification)
        .mock.calls.map(([device, body]) => ({
          to: (device as { endpoint: string }).endpoint.split('/').pop(),
          ...(JSON.parse(String(body)) as {
            body?: string;
            title?: string;
            url?: string;
          }),
        }));

    it('tells the student and the guardian, and the staff once per school', async () => {
      prisma.ledgerEntry.findMany.mockResolvedValue([
        due('e1', 'kid', 'Martín Soto'),
        due('e2', 'adult', 'Camila Rojas'),
      ]);

      await service().runDueReminders(nineAm);

      const sent = payloads();
      expect(sent).toEqual(
        matching.arrayContaining([
          matching.objectContaining({
            to: 'kid',
            title: 'Mañana vence tu mensualidad',
            url: '/student',
          }),
          matching.objectContaining({
            to: 'adult',
            title: 'Mañana vence tu mensualidad',
          }),
          matching.objectContaining({
            to: 'mom',
            title: 'Mañana vence la mensualidad de Martín',
            url: '/familia?hijo=kid&dojo=dojo-1&ver=pagos',
          }),
          matching.objectContaining({
            to: 'sensei',
            title: 'Mañana vencen 2 mensualidades',
          }),
        ]),
      );
      expect(sent).toHaveLength(4);
      expect(sent.find((p) => p.to === 'mom')?.body).toContain('$25.000');
    });

    it('sends one more reminder three days after the due date', async () => {
      prisma.ledgerEntry.findMany.mockResolvedValue([
        due('e3', 'adult', 'Camila Rojas', '2026-10-01'),
      ]);

      await service().runDueReminders(nineAm);

      expect(payloads()).toEqual([
        matching.objectContaining({
          to: 'adult',
          title: 'Quedó pendiente tu mensualidad',
        }),
      ]);
    });

    it('respects the fee switch', async () => {
      prisma.pushPreference.findMany.mockResolvedValue([
        { userId: 'adult', classOn: true, examOn: true, feeOn: false },
      ]);
      prisma.ledgerEntry.findMany.mockResolvedValue([
        due('e4', 'adult', 'Camila Rojas'),
      ]);

      await service().runDueReminders(nineAm);

      expect(payloads().map((p) => p.to)).toEqual(['sensei']);
    });
  });
});
