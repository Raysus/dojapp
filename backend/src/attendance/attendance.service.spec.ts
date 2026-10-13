import { Test, TestingModule } from '@nestjs/testing'
import { BadRequestException } from '@nestjs/common'
import { AttendanceService } from './attendance.service'
import { PrismaService } from '../prisma/prisma.service'
import { AuthorizationService } from '../authorization/authorization.service'

describe('AttendanceService', () => {
  let service: AttendanceService
  const prisma = {
    attendance: { upsert: jest.fn(), findMany: jest.fn(), count: jest.fn(), groupBy: jest.fn() },
    dojoMembership: { findMany: jest.fn() },
    dojo: { findUnique: jest.fn() },
    classSlot: { count: jest.fn(), findMany: jest.fn(), findFirst: jest.fn() },
    studentProfile: { findMany: jest.fn() },
    $transaction: jest.fn(async (ops: unknown[]) => Promise.all(ops as Promise<unknown>[])),
  }

  beforeEach(async () => {
    jest.resetAllMocks()
    prisma.classSlot.findFirst.mockResolvedValue(null)
    prisma.classSlot.findMany.mockResolvedValue([])
    prisma.$transaction.mockImplementation(async (ops: unknown[]) => Promise.all(ops as Promise<unknown>[]))
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AttendanceService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthorizationService, useValue: {
          assertInstructorInDojo: jest.fn(),
          assertStudentInDojo: jest.fn(),
        } },
      ],
    }).compile()

    service = module.get<AttendanceService>(AttendanceService)
  })

  it('counts late as present', async () => {
    prisma.attendance.upsert.mockResolvedValue({ present: true, late: true })

    await service.markAttendance({
      dojoId: 'dojo-1',
      userId: 'student-1',
      present: false,
      late: true,
      takenById: 'prof-1',
    })

    expect(prisma.attendance.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ present: true, late: true, slotId: '' }),
        update: expect.objectContaining({ present: true, late: true }),
      }),
    )
  })

  it('stores attendance per class of the schedule', async () => {
    prisma.classSlot.count.mockResolvedValue(1)
    prisma.attendance.upsert.mockResolvedValue({})

    await service.markAttendanceBatch({
      dojoId: 'dojo-1',
      takenById: 'prof-1',
      items: [
        { userId: 's1', present: true, slotId: 'slot-kids' },
        { userId: 's2', present: false, slotId: 'slot-kids' },
      ],
    })

    expect(prisma.classSlot.count).toHaveBeenCalledWith({
      where: { dojoId: 'dojo-1', id: { in: ['slot-kids'] } },
    })
    expect(prisma.attendance.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          dojoId_userId_date_slotId: expect.objectContaining({ userId: 's1', slotId: 'slot-kids' }),
        },
      }),
    )
  })

  it('rejects classes from another school', async () => {
    prisma.classSlot.count.mockResolvedValue(0)

    await expect(
      service.markAttendanceBatch({
        dojoId: 'dojo-1',
        takenById: 'prof-1',
        items: [{ userId: 's1', present: true, slotId: 'foreign' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(prisma.attendance.upsert).not.toHaveBeenCalled()
  })

  it('returns tatami safety data and regulars of the class', async () => {
    prisma.classSlot.count.mockResolvedValue(1)
    prisma.dojoMembership.findMany.mockResolvedValue([
      { userId: 's1', user: { id: 's1', name: 'Ana' } },
      { userId: 's2', user: { id: 's2', name: 'Beto' } },
    ])
    prisma.attendance.findMany.mockResolvedValue([
      { userId: 's2', present: true, late: false, note: null },
    ])
    prisma.studentProfile.findMany.mockResolvedValue([
      { userId: 's1', medicalNotes: 'Asma', emergencyName: 'Mamá', emergencyPhone: '+56911112222' },
    ])
    prisma.attendance.groupBy.mockResolvedValue([{ userId: 's1' }])

    const list = await service.getAttendanceForDate('dojo-1', 'prof-1', '2026-09-29', 'slot-1')

    expect(list[0]).toMatchObject({
      userId: 's1',
      slotId: 'slot-1',
      present: false,
      regular: true,
      medicalNotes: 'Asma',
      emergencyPhone: '+56911112222',
    })
    expect(list[1]).toMatchObject({ userId: 's2', present: true, regular: false, medicalNotes: null })
  })

  it('limits class attendance to the configured roster', async () => {
    prisma.classSlot.count.mockResolvedValue(1)
    prisma.classSlot.findFirst.mockResolvedValue({ studentIds: ['s1'], rosterConfigured: true })
    prisma.dojoMembership.findMany.mockResolvedValue([
      { userId: 's1', user: { id: 's1', name: 'Ana' } },
      { userId: 's2', user: { id: 's2', name: 'Beto' } },
    ])
    prisma.attendance.findMany.mockResolvedValue([])
    prisma.studentProfile.findMany.mockResolvedValue([])
    prisma.attendance.groupBy.mockResolvedValue([])

    const list = await service.getAttendanceForDate('dojo-1', 'prof-1', '2026-09-29', 'slot-1')

    expect(list.map(row => row.userId)).toEqual(['s1'])
  })

  it('measures each student against the classes they attend', async () => {
    const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`)
    prisma.dojo.findUnique.mockResolvedValue({ id: 'dojo-1', name: 'Dojo' })
    prisma.dojoMembership.findMany.mockResolvedValue([
      { userId: 'kid', user: { id: 'kid', name: 'Kid' } },
    ])
    prisma.attendance.groupBy.mockResolvedValue([
      { date: day('2026-09-01'), slotId: 'kids' },
      { date: day('2026-09-01'), slotId: 'adults' },
      { date: day('2026-09-02'), slotId: 'adults' },
    ])
    prisma.attendance.findMany.mockResolvedValue([
      { userId: 'kid', date: day('2026-09-01'), slotId: 'kids' },
    ])

    const metrics = await service.getAttendanceMetrics('dojo-1', 'prof-1')

    expect(metrics.totalClasses).toBe(3)
    expect(metrics.students[0]).toMatchObject({
      attendedClasses: 1,
      totalClasses: 1,
      attendancePercentage: 100,
    })
  })
})
