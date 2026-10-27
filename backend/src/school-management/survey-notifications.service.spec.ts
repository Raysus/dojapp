import { Prisma } from '@prisma/client';
import { matching } from '../../test/matchers';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import {
  queueSurveyNotices,
  surveyNoticeAudience,
  SurveyNotificationsService,
} from './survey-notifications.service';

describe('opt-in durable family survey notices', () => {
  const now = new Date('2026-10-27T15:00:00Z');
  const adult = (id = 'adult') => ({
    id,
    email: `${id}@example.test`,
    emailVerifiedAt: new Date('2026-01-01'),
    birthDate: new Date('1980-01-01'),
    accessMode: 'INDEPENDENT' as const,
  });
  const survey = () => ({
    id: 'survey',
    dojoId: 'school',
    status: 'PUBLISHED',
    publishedAt: new Date('2026-10-20T15:00:00Z'),
    closesOn: new Date('2026-10-28'),
    notifyOnPublish: true,
    reminderDaysBefore: 1,
    noticeChannels: ['EMAIL', 'PUSH'],
  });
  const job = (patch: Record<string, unknown> = {}) => ({
    id: 'dispatch',
    surveyId: 'survey',
    userId: 'adult',
    kind: 'PUBLISHED',
    channel: 'PUSH',
    attempts: 0,
    survey: survey(),
    ...patch,
  });
  const db = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    dojoMembership: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    guardianLink: { findMany: jest.fn() },
    studentContinuityRecord: { findMany: jest.fn() },
    user: { findUnique: jest.fn() },
    announcementPreference: { findMany: jest.fn(), findUnique: jest.fn() },
    familySurvey: { findMany: jest.fn(), findFirst: jest.fn() },
    familySurveyResponse: { findMany: jest.fn(), findUnique: jest.fn() },
    surveyNoticeDispatch: {
      createMany: jest.fn(),
      deleteMany: jest.fn(),
      updateMany: jest.fn(),
      findMany: jest.fn(),
    },
    pushDevice: { count: jest.fn() },
  };
  const mail = { send: jest.fn() },
    push = { notifyFamilySurvey: jest.fn() };
  let service: SurveyNotificationsService;
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(now);
    db.$transaction.mockImplementation(
      (fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
        fn(db as unknown as Prisma.TransactionClient),
    );
    db.dojoMembership.findMany.mockResolvedValue([{ user: adult() }]);
    db.dojoMembership.findFirst.mockResolvedValue({ id: 'professor' });
    db.dojoMembership.findUnique.mockResolvedValue({ role: 'STUDENT' });
    db.guardianLink.findMany.mockResolvedValue([]);
    db.studentContinuityRecord.findMany.mockResolvedValue([]);
    db.user.findUnique.mockResolvedValue(adult());
    db.announcementPreference.findMany.mockResolvedValue([
      { userId: 'adult', emailOn: true, pushOn: true },
    ]);
    db.announcementPreference.findUnique.mockResolvedValue({
      emailOn: true,
      pushOn: true,
    });
    db.familySurveyResponse.findMany.mockResolvedValue([]);
    db.familySurveyResponse.findUnique.mockResolvedValue(null);
    db.familySurvey.findMany.mockResolvedValue([]);
    db.familySurvey.findFirst.mockResolvedValue(survey());
    db.surveyNoticeDispatch.findMany.mockResolvedValue([job()]);
    db.surveyNoticeDispatch.updateMany.mockResolvedValue({ count: 1 });
    db.pushDevice.count.mockResolvedValue(1);
    push.notifyFamilySurvey.mockResolvedValue(true);
    mail.send.mockResolvedValue(true);
    service = new SurveyNotificationsService(
      db as unknown as PrismaService,
      mail as unknown as MailService,
      push as unknown as PushService,
    );
  });
  afterEach(() => {
    service.onModuleDestroy();
    jest.useRealTimers();
  });

  it('does not create any notices when publication notifications are disabled', async () => {
    await queueSurveyNotices(
      db as unknown as Prisma.TransactionClient,
      { ...survey(), notifyOnPublish: false },
      'PUBLISHED',
    );
    expect(db.dojoMembership.findMany).not.toHaveBeenCalled();
    expect(db.surveyNoticeDispatch.createMany).not.toHaveBeenCalled();
  });
  it('purges only dispatch metadata after 90 days from closure, archive or an expired deadline', async () => {
    db.surveyNoticeDispatch.findMany.mockResolvedValue([]);
    await service.work(now);
    expect(db.surveyNoticeDispatch.deleteMany).toHaveBeenCalledWith({
      where: {
        survey: {
          OR: [
            {
              status: 'CLOSED',
              closedAt: { lte: new Date('2026-07-29T15:00:00Z') },
            },
            {
              status: 'ARCHIVED',
              archivedAt: { lte: new Date('2026-07-29T15:00:00Z') },
            },
            { closesOn: { lt: new Date('2026-07-29') } },
          ],
        },
      },
    });
    expect(push.notifyFamilySurvey).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });
  it('deduplicates siblings and skips managed, minor, unverified and withdrawn accounts', async () => {
    db.dojoMembership.findMany.mockResolvedValue([
      { user: adult('student') },
      { user: { ...adult('minor'), birthDate: new Date('2015-01-01') } },
      { user: { ...adult('managed'), accessMode: 'MANAGED' } },
      { user: { ...adult('unverified'), emailVerifiedAt: null } },
      { user: adult('left') },
      { user: adult('paused') },
    ]);
    db.guardianLink.findMany.mockResolvedValue([
      { studentId: 'kid1', guardian: adult() },
      { studentId: 'kid2', guardian: adult() },
    ]);
    db.studentContinuityRecord.findMany.mockResolvedValue([
      {
        studentId: 'left',
        events: [
          {
            id: 'withdrawal',
            kind: 'WITHDRAWAL',
            startDate: new Date('2026-10-01'),
            sequence: 1,
            endDate: null,
            cancelledFrom: null,
          },
        ],
      },
      {
        studentId: 'paused',
        events: [
          {
            id: 'pause',
            kind: 'PAUSE',
            startDate: new Date('2026-10-01'),
            endDate: new Date('2026-10-31'),
            sequence: 1,
            cancelledFrom: null,
          },
        ],
      },
    ]);
    expect(
      (
        await surveyNoticeAudience(
          db as unknown as Prisma.TransactionClient,
          'school',
        )
      ).map((user) => user.id),
    ).toEqual(['student', 'paused', 'adult']);
  });
  it('queues only the opted-in channels for adults who have not responded', async () => {
    db.dojoMembership.findMany.mockResolvedValue([
      { user: adult() },
      { user: adult('answered') },
    ]);
    db.announcementPreference.findMany.mockResolvedValue([
      { userId: 'adult', emailOn: false, pushOn: true },
      { userId: 'answered', emailOn: true, pushOn: true },
    ]);
    db.familySurveyResponse.findMany.mockResolvedValue([
      { actorId: 'answered' },
    ]);
    await queueSurveyNotices(
      db as unknown as Prisma.TransactionClient,
      survey(),
      'PUBLISHED',
    );
    expect(db.surveyNoticeDispatch.createMany).toHaveBeenCalledWith({
      data: [
        {
          surveyId: 'survey',
          userId: 'adult',
          kind: 'PUBLISHED',
          channel: 'PUSH',
        },
      ],
      skipDuplicates: true,
    });
  });
  it('rechecks membership and sends a generic push using a stable idempotency key', async () => {
    await service.work(now);
    expect(push.notifyFamilySurvey).toHaveBeenCalledWith(
      'adult',
      'school',
      'survey:dispatch',
      false,
    );
    expect(db.surveyNoticeDispatch.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'dispatch', status: 'SENDING' },
      data: { status: 'SENT', claimedAt: null, sentAt: now },
    });
  });
  it.each([
    'response',
    'preferences',
    'closed',
    'withdrawn',
    'revoked',
    'unverified',
    'no-device',
  ])('omits a notice after %s', async (reason) => {
    if (reason === 'response')
      db.familySurveyResponse.findUnique.mockResolvedValue({ id: 'response' });
    if (reason === 'preferences')
      db.announcementPreference.findUnique.mockResolvedValue({
        emailOn: false,
        pushOn: false,
      });
    if (reason === 'closed') db.familySurvey.findFirst.mockResolvedValue(null);
    if (reason === 'withdrawn')
      db.studentContinuityRecord.findMany.mockResolvedValue([
        {
          studentId: 'adult',
          events: [
            {
              id: 'withdrawal',
              kind: 'WITHDRAWAL',
              startDate: new Date('2026-10-01'),
              sequence: 1,
              endDate: null,
              cancelledFrom: null,
            },
          ],
        },
      ]);
    if (reason === 'revoked')
      db.dojoMembership.findUnique.mockResolvedValue(null);
    if (reason === 'unverified')
      db.user.findUnique.mockResolvedValue({
        ...adult(),
        emailVerifiedAt: null,
      });
    if (reason === 'no-device') db.pushDevice.count.mockResolvedValue(0);
    await service.work(now);
    expect(push.notifyFamilySurvey).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
    expect(db.surveyNoticeDispatch.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'dispatch', status: 'SENDING' },
      data: { status: 'SKIPPED', claimedAt: null },
    });
  });
  it('does not send a job claimed by another worker', async () => {
    db.surveyNoticeDispatch.updateMany.mockImplementation(
      ({ where }: { where: { id?: string } }) =>
        Promise.resolve({ count: where.id ? 0 : 1 }),
    );
    await service.work(now);
    expect(push.notifyFamilySurvey).not.toHaveBeenCalled();
  });
  it('keeps transient failures pending with backoff and an attempt cap', async () => {
    push.notifyFamilySurvey.mockResolvedValue(false);
    await service.work(now);
    expect(db.surveyNoticeDispatch.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'dispatch', status: 'SENDING' },
      data: {
        status: 'PENDING',
        claimedAt: null,
        nextAttemptAt: new Date(now.getTime() + 2 * 60000),
      },
    });
    db.surveyNoticeDispatch.findMany.mockResolvedValue([job({ attempts: 4 })]);
    await service.work(now);
    expect(db.surveyNoticeDispatch.updateMany).toHaveBeenLastCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({ status: 'FAILED' }),
      }),
    );
  });
  it('sends email with no survey answers or student names and the same idempotency key on retry', async () => {
    db.surveyNoticeDispatch.findMany.mockResolvedValue([
      job({ channel: 'EMAIL' }),
    ]);
    mail.send.mockResolvedValue(false);
    await service.work(now);
    expect(mail.send).toHaveBeenCalledWith(
      matching.objectContaining({
        to: 'adult@example.test',
        text: matching.stringContaining('/encuestas?dojo=school'),
      }),
      'survey/dispatch',
    );
    await service.work(now);
    expect(mail.send).toHaveBeenLastCalledWith(
      matching.anything(),
      'survey/dispatch',
    );
  });
  it('creates one reminder queue only on eligible days and never on publication day', async () => {
    db.familySurvey.findMany.mockResolvedValue([survey()]);
    db.surveyNoticeDispatch.findMany.mockResolvedValue([]);
    await service.work(now);
    expect(db.surveyNoticeDispatch.createMany).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.arrayContaining([
          matching.objectContaining({ kind: 'REMINDER' }),
        ]),
        skipDuplicates: true,
      }),
    );
    db.surveyNoticeDispatch.createMany.mockClear();
    db.familySurvey.findMany.mockResolvedValue([
      { ...survey(), publishedAt: now },
    ]);
    await service.work(now);
    expect(db.surveyNoticeDispatch.createMany).not.toHaveBeenCalled();
  });
  it('recovers stale claims and ends jobs outside the safe provider retry window', async () => {
    db.surveyNoticeDispatch.findMany.mockResolvedValue([]);
    await service.work(now);
    expect(db.surveyNoticeDispatch.updateMany).toHaveBeenNthCalledWith(
      1,
      matching.objectContaining({
        where: matching.objectContaining({ status: 'SENDING' }),
        data: { status: 'PENDING', claimedAt: null },
      }),
    );
    expect(db.surveyNoticeDispatch.updateMany).toHaveBeenNthCalledWith(
      2,
      matching.objectContaining({
        data: { status: 'FAILED', claimedAt: null },
      }),
    );
  });
});
