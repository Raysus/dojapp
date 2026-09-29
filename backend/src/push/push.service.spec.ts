import { Prisma } from '@prisma/client'
import webpush from 'web-push'
import { sendFcm } from './push.fcm'
import { PushService } from './push.service'

jest.mock('web-push', () => ({
  __esModule: true,
  default: {
    setVapidDetails: jest.fn(),
    sendNotification: jest.fn(),
    generateVAPIDKeys: jest.fn(() => ({ publicKey: 'pub', privateKey: 'priv' })),
  },
}))

jest.mock('./push.fcm', () => ({
  sendFcm: jest.fn().mockResolvedValue('sent'),
}))

describe('PushService', () => {
  const keys = webpush.generateVAPIDKeys()
  const prisma = {
    pushPreference: { findUnique: jest.fn(), findMany: jest.fn(), upsert: jest.fn() },
    pushDevice: { findMany: jest.fn(), count: jest.fn(), upsert: jest.fn(), delete: jest.fn(), deleteMany: jest.fn() },
    pushDelivery: { create: jest.fn(), delete: jest.fn().mockResolvedValue({}) },
    pushVapidKey: { findUnique: jest.fn(), create: jest.fn() },
    dojo: { findUnique: jest.fn() },
    dojoEvent: { findMany: jest.fn() },
    dojoMembership: { findMany: jest.fn() },
    ledgerEntry: { findMany: jest.fn() },
    guardianLink: { findMany: jest.fn() },
  }

  beforeEach(() => {
    jest.clearAllMocks()
    process.env.VAPID_PUBLIC_KEY = keys.publicKey
    process.env.VAPID_PRIVATE_KEY = keys.privateKey
    prisma.pushDelivery.create.mockResolvedValue({ id: 'delivery' })
    prisma.pushDevice.findMany.mockResolvedValue([
      { userId: 'student-1', endpoint: 'https://push.example/1', p256dh: 'k', auth: 'a' },
    ])
    prisma.pushPreference.findUnique.mockResolvedValue(null)
    prisma.pushPreference.findMany.mockResolvedValue([])
    prisma.guardianLink.findMany.mockResolvedValue([])
    prisma.dojo.findUnique.mockResolvedValue({ name: 'Hombu' })
    ;(webpush.sendNotification as jest.Mock).mockResolvedValue({})
  })

  function service() {
    return new PushService(prisma as never)
  }

  it('sends an exam notice once', async () => {
    const calledAt = new Date('2026-09-29T15:00:00.000Z')
    await service().notifyExamCalled({
      id: 'call-1',
      userId: 'student-1',
      dojoId: 'dojo-1',
      calledAt,
      notes: null,
      targetGrade: { name: '1er kyu' },
    })

    expect(webpush.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: 'https://push.example/1' }),
      expect.stringContaining('Te llamaron a examen'),
    )
    expect(prisma.pushDelivery.create).toHaveBeenCalledWith({
      data: {
        dedupeKey: `exam:call-1:${calledAt.toISOString()}`,
        userId: 'student-1',
      },
    })
  })

  it('does not send again for the same call', async () => {
    prisma.pushDelivery.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: '6.19.2',
      }),
    )

    await service().notifyExamCalled({
      id: 'call-1',
      userId: 'student-1',
      dojoId: 'dojo-1',
      calledAt: new Date('2026-09-29T15:00:00.000Z'),
      notes: null,
      targetGrade: null,
    })

    expect(webpush.sendNotification).not.toHaveBeenCalled()
  })

  it('sends an exam notice through Firebase when the phone registered a token', async () => {
    prisma.pushDevice.findMany.mockResolvedValue([
      { userId: 'student-1', endpoint: 'fcm-token', p256dh: '-', auth: '-', kind: 'fcm' },
    ])

    await service().notifyExamCalled({
      id: 'call-fcm',
      userId: 'student-1',
      dojoId: 'dojo-1',
      calledAt: new Date('2026-09-29T17:00:00.000Z'),
      notes: null,
      targetGrade: null,
    })

    expect(sendFcm).toHaveBeenCalledWith(
      'fcm-token',
      expect.objectContaining({ url: '/student#examen' }),
    )
    expect(webpush.sendNotification).not.toHaveBeenCalled()
  })

  it('drops a subscription the browser already revoked', async () => {
    const gone = Object.assign(new Error('gone'), { statusCode: 410 })
    ;(webpush.sendNotification as jest.Mock).mockRejectedValue(gone)

    await service().notifyExamCalled({
      id: 'call-2',
      userId: 'student-1',
      dojoId: 'dojo-1',
      calledAt: new Date('2026-09-29T16:00:00.000Z'),
      notes: null,
      targetGrade: null,
    })

    expect(prisma.pushDevice.delete).toHaveBeenCalledWith({
      where: { endpoint: 'https://push.example/1' },
    })
    expect(prisma.pushDelivery.delete).toHaveBeenCalled()
  })

  it('skips the exam when the person turned it off', async () => {
    prisma.pushPreference.findMany.mockResolvedValue([
      { userId: 'student-1', classOn: true, examOn: false, feeOn: true },
    ])

    await service().notifyExamCalled({
      id: 'call-3',
      userId: 'student-1',
      dojoId: 'dojo-1',
      calledAt: new Date(),
      notes: null,
      targetGrade: null,
    })

    expect(webpush.sendNotification).not.toHaveBeenCalled()
  })

  it('also tells the guardians, pointing them to the family page', async () => {
    const calledAt = new Date('2026-09-29T18:00:00.000Z')
    prisma.guardianLink.findMany.mockResolvedValue([{ guardianId: 'mom', student: { name: 'Ana Pérez' } }])
    prisma.pushDevice.findMany.mockResolvedValue([
      { userId: 'student-1', endpoint: 'https://push.example/1', p256dh: 'k', auth: 'a' },
      { userId: 'mom', endpoint: 'https://push.example/mom', p256dh: 'k', auth: 'a' },
    ])

    await service().notifyExamCalled({
      id: 'call-4',
      userId: 'student-1',
      dojoId: 'dojo-1',
      calledAt,
      notes: null,
      targetGrade: { name: '8° kyu' },
    })

    expect(webpush.sendNotification).toHaveBeenCalledTimes(2)
    const [, payload] = (webpush.sendNotification as jest.Mock).mock.calls[1]
    expect(JSON.parse(payload)).toMatchObject({ title: 'Llamaron a examen a Ana', url: '/familia' })
    expect(prisma.pushDelivery.create).toHaveBeenCalledWith({
      data: { dedupeKey: `exam:call-4:${calledAt.toISOString()}:mom`, userId: 'mom' },
    })
  })
})
